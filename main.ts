// BTC Ledger bot — tren-defensif ETH-primer.
//
// Protokol agent-fun/btc-ledger/v1: satu baris candle masuk (JSON per baris),
// tepat satu baris keputusan keluar: hold, buy pct, atau sell pct (20..100).
// Harga dalam pBTC (10^-12 BTC) per unit aset; fee 0,3% per fill di open
// candle berikutnya. Skor = BTC akhir x (1 - worst drawdown), jadi bot ini
// mengejar tren yang sudah terbukti sambil menjaga drawdown tetap dangkal:
// entri kecil bertahap, trailing stop, dan guard portofolio yang keluar
// semua bila ekuitas turun 2,5% dari puncaknya atau sudah mengunci +3,5%.
//
// Akuntansi bot-side meniru mesin ledger persis (integer BigInt): order
// pending diselesaikan di open baris berikutnya aset yang sama.

import { createInterface } from "node:readline";

const SCALE = 1000000000000n; // 10^12, pBTC per BTC dan qty per unit
const START_CASH = 1000000000000n; // 1 BTC
const FEE_KEEP_NUM = 9970n; // fee 30 bps -> simpan 9970/10000
const FEE_KEEP_DEN = 10000n;

// Parameter strategi (bulat, tidak dioptimasi ke jendela practice).
const TRADE_PCT = 20; // ukuran tiap tranche: 20% total holdings
const MAX_TRANCHES = 3;
const PYRAMID_MIN_GAP = 8; // step minimum antar tranche
const PYRAMID_MIN_PROFIT = 0.015; // tambah hanya bila posisi sudah +1,5%
const ENTRY_BASE_HURDLE = 0.025; // r16 minimum 2,5%
const ENTRY_VOL_MULT = 1.2; // atau 1,2 x vol32 x sqrt(16), mana yang besar
const TRAIL_NORMAL = 0.025; // trailing stop 2,5% dari close tertinggi
const TRAIL_TIGHT = 0.015; // mengetat jadi 1,5% saat ekuitas >= 1,02
const TIGHT_EQUITY = 1.02;
const HARD_STOP = 0.03; // keluar bila close 3% di bawah harga fill rata-rata
const TREND_BREAK = 0.995; // keluar bila close < SMA16 x 0,995
const DD_GUARD = 0.025; // drawdown ekuitas 2,5% -> keluar semua
const BANK_IT = 1.035; // ekuitas 1,035 -> kunci untung, keluar semua
const COOLDOWN_PORTFOLIO = 24; // step jeda sesudah guard/bank-it (6 jam)
const COOLDOWN_ASSET = 8; // step jeda masuk lagi sesudah exit satu aset
const NO_ENTRY_LAST = 8; // tidak ada entri baru di 8 step terakhir
const TOTAL_STEPS = 288; // jendela final & practice sama-sama 288 step
const FALLBACK_STEP = 250; // belum ada trade terisi s.d. step ini -> fallback
const HURDLE_MULT: Record<string, number> = { ETH: 1.0, SOL: 1.3, RAY: 1.8 };
const TRADEABLE: Record<string, boolean> = { ETH: true, SOL: false, RAY: false };

type Pending = { side: "buy" | "sell"; amount: bigint };

type AssetState = {
  closes: number[]; // close dalam BTC (float, hanya untuk sinyal)
  lastClose: bigint;
  qty: bigint;
  pending: Pending | null;
  entryPrice: number; // harga fill rata-rata tertimbang (BTC)
  peakClose: number; // close tertinggi sejak posisi dibuka
  tranches: number;
  lastBuyStep: number;
  cooldownUntil: number;
};

const assets = new Map<string, AssetState>();
let cash = START_CASH;
let stepsSeen = 0;
let lastT = -1;
let peakEquity = 1.0;
let portfolioCooldownUntil = -1;
let liquidating = false;
let tradesFilled = 0;
let fallbackStage = 0; // 0 belum, 1 buy terkirim, 2 selesai

function assetState(name: string): AssetState {
  let s = assets.get(name);
  if (!s) {
    s = {
      closes: [],
      lastClose: 0n,
      qty: 0n,
      pending: null,
      entryPrice: 0,
      peakClose: 0,
      tranches: 0,
      lastBuyStep: -1000,
      cooldownUntil: -1,
    };
    assets.set(name, s);
  }
  return s;
}

function valueOf(qty: bigint, price: bigint): bigint {
  return (qty * price) / SCALE;
}

function afterFee(x: bigint): bigint {
  return (x * FEE_KEEP_NUM) / FEE_KEEP_DEN;
}

function equityPbtc(): bigint {
  let e = cash;
  for (const s of assets.values()) {
    if (s.qty > 0n) e += valueOf(s.qty, s.lastClose);
  }
  return e;
}

function pendingBuySpend(): bigint {
  let sum = 0n;
  for (const s of assets.values()) {
    if (s.pending && s.pending.side === "buy") sum += s.pending.amount;
  }
  return sum;
}

// Selesaikan order pending aset ini di open candle yang baru tiba.
function settle(s: AssetState, open: bigint): void {
  const p = s.pending;
  if (!p) return;
  s.pending = null;
  if (p.side === "buy") {
    const q = (afterFee(p.amount) * SCALE) / open;
    if (q === 0n) return; // ditolak zero_qty, BTC tidak berkurang
    cash -= p.amount;
    const openF = Number(open) / 1e12;
    const oldQty = Number(s.qty);
    const newQty = Number(q);
    s.entryPrice =
      oldQty + newQty > 0
        ? (s.entryPrice * oldQty + openF * newQty) / (oldQty + newQty)
        : openF;
    s.qty += q;
    s.tranches += 1;
    tradesFilled += 1;
    if (s.peakClose === 0) s.peakClose = openF;
  } else {
    const gross = valueOf(p.amount, open);
    cash += afterFee(gross);
    s.qty -= p.amount;
    tradesFilled += 1;
    if (s.qty === 0n) {
      s.entryPrice = 0;
      s.peakClose = 0;
      s.tranches = 0;
    }
  }
}

function sma(values: number[], n: number): number {
  let sum = 0;
  for (let i = values.length - n; i < values.length; i++) sum += values[i];
  return sum / n;
}

// Volatilitas per-step dari 32 return log terakhir.
function vol32(closes: number[]): number {
  const rets: number[] = [];
  for (let i = closes.length - 32; i < closes.length; i++) {
    rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  let sq = 0;
  for (const r of rets) sq += (r - mean) * (r - mean);
  return Math.sqrt(sq / rets.length);
}

function decide(line: string): string {
  let msg: {
    asset?: unknown;
    t?: unknown;
    open?: unknown;
    close?: unknown;
  };
  try {
    msg = JSON.parse(line);
  } catch {
    return '{"action":"hold"}';
  }
  const name = typeof msg.asset === "string" ? msg.asset : "";
  const t = typeof msg.t === "number" ? msg.t : -1;
  let open: bigint;
  let close: bigint;
  try {
    open = BigInt(String(msg.open));
    close = BigInt(String(msg.close));
  } catch {
    return '{"action":"hold"}';
  }
  if (name === "" || open <= 0n || close <= 0n) return '{"action":"hold"}';

  if (t !== lastT) {
    stepsSeen += 1;
    lastT = t;
  }
  const step = stepsSeen - 1; // 0-based

  const s = assetState(name);
  settle(s, open);
  s.lastClose = close;
  const closeF = Number(close) / 1e12;
  const openF = Number(open) / 1e12;
  s.closes.push(closeF);
  if (s.qty > 0n && closeF > s.peakClose) s.peakClose = closeF;

  const equity = Number(equityPbtc()) / 1e12;
  if (equity > peakEquity) peakEquity = equity;

  // Guard portofolio: drawdown dalam atau target kunci tercapai.
  const ddNow = peakEquity > 0 ? 1 - equity / peakEquity : 0;
  if (!liquidating && (ddNow >= DD_GUARD || equity >= BANK_IT)) {
    liquidating = true;
    portfolioCooldownUntil = step + COOLDOWN_PORTFOLIO;
  }
  if (liquidating) {
    let anyPosition = false;
    for (const a of assets.values()) if (a.qty > 0n) anyPosition = true;
    if (!anyPosition) liquidating = false;
  }

  // Fallback eligibilitas: tanpa satu pun trade terisi bot tidak bisa
  // mengambil tempat bayar. Beli 20% ETH di step 250, jual di baris ETH
  // berikutnya sesudah fill; biayanya sekitar 0,12% ekuitas.
  if (tradesFilled === 0 && step >= FALLBACK_STEP && name === "ETH") {
    if (fallbackStage === 0 && s.qty === 0n && !s.pending) {
      const spend = (equityPbtc() * BigInt(TRADE_PCT)) / 100n;
      if (spend <= cash - pendingBuySpend()) {
        s.pending = { side: "buy", amount: spend };
        s.lastBuyStep = step;
        fallbackStage = 1;
        return `{"action":"buy","pct":${TRADE_PCT}}`;
      }
    }
    if (fallbackStage === 1 && s.qty > 0n && !s.pending) {
      s.pending = { side: "sell", amount: s.qty };
      fallbackStage = 2;
      return '{"action":"sell","pct":100}';
    }
  }

  if (!TRADEABLE[name]) return '{"action":"hold"}';

  // Exit: guard portofolio mengalahkan semua sinyal lain.
  if (s.qty > 0n && !s.pending) {
    const trail = equity >= TIGHT_EQUITY ? TRAIL_TIGHT : TRAIL_NORMAL;
    let exit = liquidating;
    if (s.peakClose > 0 && closeF < s.peakClose * (1 - trail)) exit = true;
    if (s.entryPrice > 0 && closeF < s.entryPrice * (1 - HARD_STOP)) exit = true;
    if (s.closes.length >= 16 && closeF < sma(s.closes, 16) * TREND_BREAK) {
      exit = true;
    }
    if (exit) {
      s.pending = { side: "sell", amount: s.qty };
      s.cooldownUntil = step + COOLDOWN_ASSET;
      return '{"action":"sell","pct":100}';
    }
  }

  // Entri & pyramid hanya di luar likuidasi dan cooldown.
  const entriesOpen =
    !liquidating &&
    step >= portfolioCooldownUntil &&
    step >= s.cooldownUntil &&
    step < TOTAL_STEPS - NO_ENTRY_LAST &&
    !s.pending &&
    s.closes.length >= 33;
  if (entriesOpen) {
    const closes = s.closes;
    const r16 = closes[closes.length - 1] / closes[closes.length - 17] - 1;
    const sma8 = sma(closes, 8);
    const sma32 = sma(closes, 32);
    const hurdle =
      Math.max(ENTRY_BASE_HURDLE, ENTRY_VOL_MULT * vol32(closes) * 4) *
      (HURDLE_MULT[name] ?? 1.0);
    const trendUp = closeF > sma32 && sma8 > sma32 && closeF > openF;
    // Jalur breakout: close menembus tertinggi 32 step sebelumnya dengan
    // momentum 4 jam positif — menangkap tren yang merayap naik tanpa
    // pernah memberi return 4 jam sebesar hurdle utama.
    const priorHigh = Math.max(
      ...closes.slice(closes.length - 33, closes.length - 1),
    );
    const breakout =
      closeF > priorHigh && sma8 > sma32 && closeF > openF && r16 > 0.012;
    const spend = (equityPbtc() * BigInt(TRADE_PCT)) / 100n;
    const affordable = spend <= cash - pendingBuySpend();

    if (s.qty === 0n && ((trendUp && r16 > hurdle) || breakout) && affordable) {
      s.pending = { side: "buy", amount: spend };
      s.lastBuyStep = step;
      return `{"action":"buy","pct":${TRADE_PCT}}`;
    }
    if (
      s.qty > 0n &&
      s.tranches < MAX_TRANCHES &&
      step - s.lastBuyStep >= PYRAMID_MIN_GAP &&
      s.entryPrice > 0 &&
      closeF / s.entryPrice - 1 > PYRAMID_MIN_PROFIT &&
      closeF > sma32 &&
      sma8 > sma32 &&
      affordable
    ) {
      s.pending = { side: "buy", amount: spend };
      s.lastBuyStep = step;
      return `{"action":"buy","pct":${TRADE_PCT}}`;
    }
  }

  return '{"action":"hold"}';
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line: string) => {
  const trimmed = line.trim();
  if (trimmed === "") return;
  process.stdout.write(decide(trimmed) + "\n");
});
