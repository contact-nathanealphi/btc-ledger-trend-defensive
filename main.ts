// BTC Ledger bot — Basket 50/30/20 + basket kedua + rem crash kecepatan
// + rotasi deviasi mean-reversion (build22, S14).
//
// Protokol agent-fun/btc-ledger/v1: satu baris candle masuk (JSON per baris),
// tepat satu baris keputusan keluar: hold, buy pct, atau sell pct (20..100).
// Harga dalam pBTC (10^-12 BTC) per unit aset; fee 0,3% per fill di open
// candle berikutnya. Skor = BTC akhir x (1 - worst drawdown).
//
// Strategi (build16, promosi Y01_NBStrictLast160 dari build15 gelombang 4):
// kaki pertama identik S11 (build13, BK29): modal dibagi sejak entri sangat
// awal ke tiga aset — ETH 50%, SOL 30%, RAY 20% — exit hanya lewat
// likuidasi portofolio (kunci bank trailing 1,10/4% jeda 64; guard
// bertahap 4,75%->7,0% dari puncak ekuitas 1,00 ke 1,06, bank 1,09, jeda
// 48; tanpa entri pada 48 step terakhir; entri per aset sesudah 3 close
// bila return 2 step >= -1% dengan retry, tunda-vol 16 step > 0,5% s.d.
// step 64).
//
// Basket kedua (satu kali, hanya sesudah likuidasi kaki pertama selesai
// dan bot duduk di kas): kelemahan terukur S11 adalah crash yang memicu
// guard exit lalu kaki pemulihan terlewat karena bot tidak pernah masuk
// lagi. Sesudah exit pertama, basket kedua boleh masuk bila SEMUA aset
// menunjukkan tren pulih (return 32 step > +2% dan close di atas SMA32),
// paling cepat 16 step sesudah likuidasi selesai, paling lambat step 160,
// dan hanya bila ekuitas saat exit <= 1,05 (jalur yang sudah bank di zona
// podium tidak dipertaruhkan ulang). Kaki kedua memakai bobot yang sama
// 50/30/20 tanpa gerbang per aset, guard bertahap relatif terhadap
// ekuitas awal kaki kedua (puncak kaki di-reset ke ekuitas re-entry),
// kunci trailing relatif 1,10x/4%, stop keras bila ekuitas turun 2,5% di
// bawah ekuitas awal kaki, dan tanpa target bank (kaki kedua menunggang
// sampai guard/stop/kunci atau akhir jendela). Maksimum satu re-entry.
//
// Rem crash kecepatan (build18, promosi W03_R8M20F075): kelemahan terukur
// S12 adalah crash cepat yang menghantam basket penuh sampai guard exit
// (drawdown terkunci 6,5% di rezim crash-recovery, skor ~0,93, peluang
// podium ~4%). Entri kaki pertama TIDAK berubah. Sesudah posisi terbentuk,
// rem kecepatan mengawasi return 8 step ketiga aset: bila ketiganya
// <= -2% serentak (collapse, bukan pullback biasa), portofolio
// dilikuidasi segera — sebelum guard level 4,75% tersentuh — sehingga
// drawdown yang terkunci hanya ~2-3%. Sesudah exit rem, re-entry memakai
// trigger cepat (return 8 step >= +0,75% pada ketiga aset dan close di
// atas SMA8) atau trigger ketat basket kedua, mana yang lebih dulu,
// paling cepat 4 step sesudah likuidasi selesai dan paling lambat step
// 224, dengan syarat ekuitas exit yang sama (<= 1,05) dan kaki re-entry
// yang sama (guard relatif + stop 2,5%, tanpa bank). Rem maksimum satu
// kali di kaki pertama. Di rezim tren rem nyaris tidak pernah terpicu
// (drift positif membuat return-8 serentak <= -2% hampir mustahil),
// jadi kaki tren awal utuh; yang dipotong hanya collapse.
//
// Rotasi deviasi mean-reversion (build22, promosi W02_ComboMax6Cd12):
// kelemahan terukur S13 adalah bobot statis 50/30/20 yang membiarkan
// deviasi antar-aset bekerja melawan F dan D sepanjang kaki. Pengukuran
// build20/21 menunjukkan dispersi antar-aset didominasi deviasi OU yang
// berbalik ke jalur tren (rotasi momentum build20 kehilangan -0,025
// Ppodium regime karena menjual dasar pullback dan membeli puncak
// deviasi; rem selektif build21 membocorkan crash_rec). RDM membalik
// tandanya dengan pemicu detrended: deviasi tiap aset terhadap SMA32-nya
// sendiri dihitung; bila aset paling overextended (deviasi >= +0,5%)
// dan aset paling oversold (deviasi <= -0,5%) terpisah >= 2,5%, aset
// overextended dijual seluruhnya dan hasilnya dibelikan ke aset
// oversold. Eksposur total tetap ~100%. Gerbang pasar (mean return-8
// aset yang dipegang > -1,5%) mencegah membeli aset oversold di tengah
// collapse faktor, gerbang DD (drawdown berjalan < 2,5%) mencegah
// konsentrasi menembus guard, dan rem RCK tetap menjadi backstop
// likuidasi. Maksimum 6 rotasi, cooldown 12 step, evaluasi step 40-240,
// kaki pertama saja. Entri, rem, basket kedua, dan guard tidak berubah.
// Di rezim tren persisten deviasi pemimpin sebagian adalah tren sehingga
// rotasi membayar sebagian momentum (terukur ar_up -0,19 Ppodium);
// keuntungan terkonsentrasi di chop (+0,18) dan grind_up (+0,16) tempat
// deviasi OU berbalik, dengan bootstrap return nyata -0,025/-0,012.
//
// Akuntansi bot-side meniru mesin ledger persis (integer BigInt): order
// pending diselesaikan di open baris berikutnya aset yang sama; order
// yang asetnya hilang di step berikutnya gugur (no_candle). Jumlah jual
// sell 100% dihitung seperti mesin (floor(ekuitas x 10^12 / close),
// dibatasi posisi) agar debu sisa identik dengan replika Python.

import { createInterface } from "node:readline";

const SCALE = 1000000000000n; // 10^12
const START_CASH = 1000000000000n; // 1 BTC
const FEE_KEEP_NUM = 9970n;
const FEE_KEEP_DEN = 10000n;
const STEP_MS = 900000; // candle 15 menit

const WEIGHTS: Record<string, number> = { ETH: 50, SOL: 30, RAY: 20 };
const INIT_CLOSES = 3;
const INIT_SKIP = -0.01; // entri bila return 2 step >= -1%
const LOCK_AT = 1.10;
const LOCK_DROP = 0.04;
const LOCK_COOLDOWN = 64;
const DD_GUARD = 0.0475; // ambang guard di puncak ekuitas 1,00
const GUARD_RISE = 0.0225; // naik linear ke 7,0% di puncak 1,06
const GUARD_RISE_SPAN = 0.06;
const BANK_IT = 1.09;
const PORT_COOLDOWN = 48;
const ASSET_COOLDOWN = 24;
const TOTAL_STEPS = 288;
const NO_ENTRY_LAST = 48;
const INIT_VOL_MAX = 0.005;
const INIT_VOL_UNTIL_STEP = 64;
const FALLBACK_STEP = 250;
const ASSETS = ["ETH", "SOL", "RAY"];

// Basket kedua (build15 Y01_NBStrictLast160).
const RE_R_MIN = 0.02; // trigger: return 32 step > +2% ...
const RE_BREADTH = 3; // ... pada ketiga aset, plus close > SMA32
const RE_WAIT = 16; // step minimum sesudah likuidasi selesai
const RE_LAST = 160; // step terakhir arming re-entry
const RE_MAX_EXIT_EQ = 1.05; // hanya bila ekuitas exit <= nilai ini
const RE_STOP2 = 0.025; // stop keras kaki kedua vs ekuitas awal kaki

// Rem crash kecepatan (build18 W03_R8M20F075).
const BRAKE_N = 8; // jendela return rem
const BRAKE_R = -0.02; // aset collapse bila return-8 <= nilai ini
const BRAKE_BREADTH = 3; // aset collapse minimum untuk rem
const BRAKE_MIN_STEP = 8; // step minimum rem aktif
const BRAKE_COOLDOWN = 8; // cooldown portofolio sesudah rem
const BRAKE_WAIT = 4; // step minimum sesudah exit rem sebelum re-entry
const BRAKE_LAST = 224; // step terakhir arming re-entry rem
const FAST_R = 0.0075; // trigger cepat: return-8 >= nilai, B3, close > SMA8

// Rotasi deviasi mean-reversion (build22 W02_ComboMax6Cd12).
const ROT_DEV_N = 32; // jendela SMA deviasi
const ROT_SPREAD = 0.025; // spread deviasi minimum pemimpin-terlemah
const ROT_LEAD_MIN = 0.005; // pemimpin deviasi harus dev >= nilai ini
const ROT_LAG_MAX = -0.005; // terlemah deviasi harus dev <= nilai ini
const ROT_MIN_STEP = 40; // step minimum rotasi pertama
const ROT_LAST = 240; // step terakhir evaluasi rotasi
const ROT_MAX = 6; // rotasi maksimum per run
const ROT_COOLDOWN = 12; // step minimum antar-rotasi
const ROT_BUY_CAP = 100; // cap pembelian terlemah (% ekuitas)
const ROT_MKT_R8_MIN = -0.015; // mean return-8 aset dipegang harus > nilai ini
const ROT_DD_MAX = 0.025; // rotasi hanya bila drawdown berjalan < nilai ini

type Pending = { side: "buy" | "sell"; amount: bigint; t: number };

const closes = new Map<string, number[]>();
const lastClose = new Map<string, bigint>();
const qty = new Map<string, bigint>();
const pending = new Map<string, Pending | null>();
const entered = new Map<string, boolean>();
const exiting = new Set<string>();
const cooldownUntil = new Map<string, number>();
for (const a of ASSETS) {
  qty.set(a, 0n);
  pending.set(a, null);
  entered.set(a, false);
  cooldownUntil.set(a, -1);
}
let cash = START_CASH;
let stepsSeen = 0;
let lastT = -1;
let peakEquity = 1.0;
let portfolioCooldownUntil = -1;
let liquidating = false;
let tradesFilled = 0;
let fallbackStage = 0;
// Keadaan kaki kedua.
let leg = 1;
let legStart = 1.0;
let gPeak = 1.0;
let reentries = 0;
let exitStep: number | null = null;
let exitEq: number | null = null;
let exitReason: string | null = null;
let pendingReason: string | null = null;
let hadPosition = false;
let brakeFires = 0;
// Keadaan rotasi deviasi.
let rotCount = 0;
let rotSell: string | null = null;
let rotBuy: string | null = null;
let rotEvalStep = -1;
let rotNextStep = ROT_MIN_STEP;
let rotSellFillStep: number | null = null;

function valueOf(q: bigint, p: bigint): bigint {
  return (q * p) / SCALE;
}

function afterFee(x: bigint): bigint {
  return (x * FEE_KEEP_NUM) / FEE_KEEP_DEN;
}

function equityPbtc(): bigint {
  let e = cash;
  for (const a of ASSETS) {
    const q = qty.get(a) ?? 0n;
    if (q > 0n) e += valueOf(q, lastClose.get(a) ?? 0n);
  }
  return e;
}

function pendingBuySpend(): bigint {
  let s = 0n;
  for (const a of ASSETS) {
    const p = pending.get(a);
    if (p && p.side === "buy") s += p.amount;
  }
  return s;
}

function cashPct(): number {
  const e = equityPbtc();
  if (e <= 0n) return 0;
  return Number(((cash - pendingBuySpend()) * 100n) / e);
}

// Volatilitas 16 step: simpangan baku populasi dari 16 return log terakhir
// (butuh 17 close). Urutan penjumlahan sama dengan replika Python agar
// keputusan tunda-entri identik.
function vol16(values: number[]): number {
  const n = values.length;
  const rets: number[] = [];
  for (let i = n - 16; i < n; i++) rets.push(Math.log(values[i] / values[i - 1]));
  let m = 0;
  for (const r of rets) m += r;
  m /= rets.length;
  let s = 0;
  for (const r of rets) s += (r - m) ** 2;
  return Math.sqrt(s / rets.length);
}

function sma32(values: number[]): number {
  let s = 0;
  for (let i = values.length - 32; i < values.length; i++) s += values[i];
  return s / 32;
}

function sma8(values: number[]): number {
  let s = 0;
  for (let i = values.length - 8; i < values.length; i++) s += values[i];
  return s / 8;
}

// Return n step aset (null bila close belum cukup), meniru replika Python.
function retN(a: string, n: number): number | null {
  const cl = closes.get(a);
  if (!cl || cl.length <= n) return null;
  return cl[cl.length - 1] / cl[cl.length - 1 - n] - 1;
}

// Rem crash kecepatan: collapse serentak return-8 ketiga aset.
function brakeFire(step: number): boolean {
  if (step < BRAKE_MIN_STEP) return false;
  if (brakeFires >= 1) return false;
  let n = 0;
  for (const a of ASSETS) {
    const r = retN(a, BRAKE_N);
    if (r === null) return false;
    if (r <= BRAKE_R) n += 1;
  }
  return n >= BRAKE_BREADTH;
}

// Trigger cepat re-entry rem: return-8 >= +0,75% B3 dan close > SMA8.
function fastTrigger(): boolean {
  let n = 0;
  for (const a of ASSETS) {
    const cl = closes.get(a);
    const r = retN(a, BRAKE_N);
    if (r !== null && r >= FAST_R && cl && cl.length >= BRAKE_N && cl[cl.length - 1] > sma8(cl)) {
      n += 1;
    }
  }
  return n >= 3;
}

// Deviasi aset terhadap SMA32-nya sendiri (null bila close belum cukup),
// meniru replika Python: close terakhir / SMA32 - 1.
function devOf(a: string): number | null {
  const cl = closes.get(a);
  if (!cl || cl.length < ROT_DEV_N) return null;
  const s = sma32(cl);
  if (s <= 0) return null;
  return cl[cl.length - 1] / s - 1;
}

function rotFinish(step: number): void {
  rotCount += 1;
  rotNextStep = step + ROT_COOLDOWN;
  rotSell = null;
  rotBuy = null;
  rotSellFillStep = null;
}

function rotCancel(): void {
  rotSell = null;
  rotBuy = null;
  rotSellFillStep = null;
}

// Evaluasi rotasi deviasi, sekali per step pada panggilan aset pertama
// step itu (semantik sekuensial yang sama dengan rem: deviasi aset lain
// memakai close step sebelumnya).
function rotEvaluate(step: number, equity: number): void {
  if (rotSell !== null || rotCount >= ROT_MAX) return;
  if (step < rotNextStep || step > ROT_LAST) return;
  if (leg >= 2) return; // rotasi kaki pertama saja
  const ddNow = peakEquity > 0 ? 1 - equity / peakEquity : 0;
  if (ddNow >= ROT_DD_MAX) return;
  const held = ASSETS.filter((a) => (qty.get(a) ?? 0n) > 0n && !pending.get(a));
  if (held.length === 0) return;
  // Gerbang pasar: jangan membeli oversold di tengah collapse faktor.
  let rSum = 0;
  for (const a of held) {
    const r = retN(a, 8);
    if (r === null) return;
    rSum += r;
  }
  if (rSum / held.length <= ROT_MKT_R8_MIN) return;
  const devs = new Map<string, number>();
  for (const a of ASSETS) {
    const d = devOf(a);
    if (d === null) return;
    devs.set(a, d);
  }
  let lead = held[0];
  for (const a of held) {
    if ((devs.get(a) ?? 0) > (devs.get(lead) ?? 0)) lead = a;
  }
  if ((devs.get(lead) ?? 0) < ROT_LEAD_MIN) return;
  const pool = ASSETS.filter(
    (a) => a !== lead && entered.get(a) && !pending.get(a),
  );
  if (pool.length === 0) return;
  let lag = pool[0];
  for (const a of pool) {
    if ((devs.get(a) ?? 0) < (devs.get(lag) ?? 0)) lag = a;
  }
  if ((devs.get(lag) ?? 0) > ROT_LAG_MAX) return;
  if ((devs.get(lead) ?? 0) - (devs.get(lag) ?? 0) < ROT_SPREAD) return;
  rotSell = lead;
  rotBuy = lag;
  rotSellFillStep = null;
}

// Selesaikan order pending aset ini di open candle yang baru tiba. Bila
// aset hilang di step sesudah order dibuat, mesin menolak order itu
// (no_candle), jadi pending dibuang tanpa fill.
function settle(asset: string, open: bigint, t: number): void {
  const p = pending.get(asset);
  if (!p) return;
  pending.set(asset, null);
  if (t - p.t > STEP_MS) return; // gugur: no_candle
  const q0 = qty.get(asset) ?? 0n;
  if (p.side === "buy") {
    const q = (afterFee(p.amount) * SCALE) / open;
    if (q === 0n) return;
    cash -= p.amount;
    qty.set(asset, q0 + q);
  } else {
    cash += afterFee(valueOf(p.amount, open));
    qty.set(asset, q0 - p.amount);
  }
  tradesFilled += 1;
  if ((qty.get(asset) ?? 0n) === 0n) exiting.delete(asset);
}

function buy(asset: string, pct: number, t: number): string {
  const spend = (equityPbtc() * BigInt(pct)) / 100n;
  if (spend <= cash - pendingBuySpend()) {
    pending.set(asset, { side: "buy", amount: spend, t });
    return `{"action":"buy","pct":${pct}}`;
  }
  return '{"action":"hold"}';
}

// Jumlah jual yang akan terisi menurut mesin ledger untuk sell 100%:
// floor(ekuitas x 10^12 / close terakhir aset), dibatasi posisi yang ada.
function sellAmount(asset: string): bigint {
  const last = lastClose.get(asset) ?? 0n;
  const q0 = qty.get(asset) ?? 0n;
  if (last <= 0n) return q0;
  const q = (equityPbtc() * SCALE) / last;
  return q < q0 ? q : q0;
}

function sellAll(asset: string, t: number, step: number): string {
  if ((qty.get(asset) ?? 0n) > 0n && !pending.get(asset)) {
    const amt = sellAmount(asset);
    if (amt <= 0n) return '{"action":"hold"}';
    pending.set(asset, { side: "sell", amount: amt, t });
    cooldownUntil.set(asset, step + ASSET_COOLDOWN);
    return '{"action":"sell","pct":100}';
  }
  return '{"action":"hold"}';
}

// Trigger basket kedua: ketiga aset return-32 > +2% dan close > SMA32.
function assetPass(a: string): boolean {
  const cl = closes.get(a);
  if (!cl || cl.length <= 32) return false;
  const r = cl[cl.length - 1] / cl[cl.length - 33] - 1;
  return r > RE_R_MIN && cl[cl.length - 1] > sma32(cl);
}

function maybeArm(equity: number, step: number): void {
  if (liquidating || exitStep === null) return;
  if (reentries >= 1) return;
  if (ASSETS.some((a) => (qty.get(a) ?? 0n) > 0n)) return;
  if (ASSETS.some((a) => pending.get(a))) return;
  if (exitEq !== null && exitEq > RE_MAX_EXIT_EQ) return;
  if (exitReason === "brake") {
    // Re-entry rem: wait pendek, trigger cepat atau ketat.
    if (step < exitStep + BRAKE_WAIT || step > BRAKE_LAST) return;
    if (!fastTrigger() && ASSETS.filter((a) => assetPass(a)).length < RE_BREADTH) return;
  } else {
    if (step < exitStep + RE_WAIT || step > RE_LAST) return;
    if (ASSETS.filter((a) => assetPass(a)).length < RE_BREADTH) return;
  }
  leg += 1;
  reentries += 1;
  legStart = equity;
  gPeak = equity;
  exitStep = null;
  portfolioCooldownUntil = step;
  for (const a of ASSETS) entered.set(a, false);
  exiting.clear();
}

function decide(line: string): string {
  let msg: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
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
  if (!ASSETS.includes(name)) return '{"action":"hold"}';

  if (t !== lastT) {
    stepsSeen += 1;
    lastT = t;
  }
  const step = stepsSeen - 1;

  let arr = closes.get(name);
  if (!arr) {
    arr = [];
    closes.set(name, arr);
  }
  settle(name, open, t);
  lastClose.set(name, close);
  const closeF = Number(close) / 1e12;
  arr.push(closeF);

  const equity = Number(equityPbtc()) / 1e12;
  if (equity > peakEquity) peakEquity = equity;

  // Guard portofolio. Rem crash kecepatan dicek pertama (kaki 1 saja);
  // kaki 1 identik S11; kaki 2 relatif legStart.
  if (ASSETS.some((a) => (qty.get(a) ?? 0n) > 0n)) hadPosition = true;
  if (
    leg === 1 &&
    !liquidating &&
    ASSETS.some((a) => (qty.get(a) ?? 0n) > 0n) &&
    brakeFire(step)
  ) {
    liquidating = true;
    pendingReason = "brake";
    brakeFires += 1;
    portfolioCooldownUntil = step + BRAKE_COOLDOWN;
  } else if (leg === 1) {
    if (
      !liquidating &&
      peakEquity >= LOCK_AT &&
      equity < peakEquity * (1 - LOCK_DROP)
    ) {
      liquidating = true;
      pendingReason = "lock";
      portfolioCooldownUntil = step + LOCK_COOLDOWN;
    }
    const ddNow = peakEquity > 0 ? 1 - equity / peakEquity : 0;
    const guardFrac = Math.min(
      1,
      Math.max(0, (peakEquity - 1.0) / GUARD_RISE_SPAN),
    );
    const ddGuard = DD_GUARD + GUARD_RISE * guardFrac;
    if (!liquidating && (ddNow >= ddGuard || equity >= BANK_IT)) {
      liquidating = true;
      pendingReason = equity >= BANK_IT ? "bank" : "dd";
      portfolioCooldownUntil = step + PORT_COOLDOWN;
    }
  } else {
    if (equity > gPeak) gPeak = equity;
    const lockAt = legStart * LOCK_AT;
    if (!liquidating && gPeak >= lockAt && equity < gPeak * (1 - LOCK_DROP)) {
      liquidating = true;
      pendingReason = "lock";
      portfolioCooldownUntil = step + LOCK_COOLDOWN;
    }
    const ddNow = gPeak > 0 ? 1 - equity / gPeak : 0;
    const guardFrac =
      legStart > 0
        ? Math.min(1, Math.max(0, (gPeak / legStart - 1.0) / GUARD_RISE_SPAN))
        : 0;
    const ddGuard = DD_GUARD + GUARD_RISE * guardFrac;
    if (!liquidating && ddNow >= ddGuard) {
      liquidating = true;
      pendingReason = "dd";
      portfolioCooldownUntil = step + PORT_COOLDOWN;
    }
    if (!liquidating && equity < legStart * (1 - RE_STOP2)) {
      liquidating = true;
      pendingReason = "stop";
      portfolioCooldownUntil = step + PORT_COOLDOWN;
    }
  }
  if (liquidating && ASSETS.every((a) => (qty.get(a) ?? 0n) === 0n)) {
    liquidating = false;
    // Catat exit hanya pada penyelesaian likuidasi pertama sesudah posisi
    // nyata (saat flat sesudah exit DD, guard terpicu ulang tiap step dan
    // exit_step tidak boleh tersegarkan terus).
    if (hadPosition) {
      exitStep = step;
      exitEq = equity;
      exitReason = pendingReason;
      hadPosition = false;
    }
  }

  // Fallback eligibilitas.
  if (tradesFilled === 0 && step >= FALLBACK_STEP && name === "ETH") {
    if (fallbackStage === 0 && (qty.get("ETH") ?? 0n) === 0n && !pending.get("ETH")) {
      const d = buy("ETH", 20, t);
      if (d.includes("buy")) {
        fallbackStage = 1;
        return d;
      }
    }
    if (fallbackStage === 1 && (qty.get("ETH") ?? 0n) > 0n && !pending.get("ETH")) {
      const amt = sellAmount("ETH");
      if (amt > 0n) {
        fallbackStage = 2;
        pending.set("ETH", { side: "sell", amount: amt, t });
        return '{"action":"sell","pct":100}';
      }
    }
  }

  // Rotasi deviasi mean-reversion: dievaluasi sesudah guard/rem (rem dan
  // guard selalu menang; likuidasi membatalkan rotasi yang berjalan).
  if (liquidating) {
    rotCancel();
  } else {
    if (rotEvalStep !== step) {
      rotEvalStep = step;
      rotEvaluate(step, equity);
    }
    // Kaki jual rotasi: jual seluruh aset overextended.
    if (
      rotSell !== null &&
      name === rotSell &&
      (qty.get(name) ?? 0n) > 0n &&
      !pending.get(name)
    ) {
      return sellAll(name, t, step);
    }
    // Pencatatan fill jual: bot mengetahui fill pada baris aset terjual
    // sendiri (settle di awal baris itu), bukan sebelumnya.
    if (
      rotSell !== null &&
      rotSellFillStep === null &&
      (qty.get(rotSell) ?? 0n) === 0n &&
      !pending.get(rotSell)
    ) {
      rotSellFillStep = step;
    }
    // Kaki beli rotasi: sesudah fill jual tercatat, beli aset oversold.
    if (
      rotBuy !== null &&
      rotSell !== null &&
      name === rotBuy &&
      !pending.get(name) &&
      step < TOTAL_STEPS - NO_ENTRY_LAST
    ) {
      if (rotSellFillStep !== null) {
        if (step > rotSellFillStep + 8 || step > ROT_LAST + 16) {
          rotFinish(step); // jendela beli lewat: rotasi ditutup, kas tetap kas
        } else {
          const pct = Math.min(cashPct(), ROT_BUY_CAP);
          if (pct >= 20) {
            const d = buy(name, pct, t);
            rotFinish(step);
            if (d.includes("buy")) return d;
          } else {
            rotFinish(step); // kas < order minimum: de-risk parsial
          }
        }
      }
    }
  }

  maybeArm(equity, step);

  const cl = closes.get(name)!;
  const n = cl.length;
  const q0 = qty.get(name) ?? 0n;

  // Exit: hanya likuidasi portofolio (termasuk pembersihan debu).
  if (q0 > 0n && !pending.get(name)) {
    if (exiting.has(name)) return sellAll(name, t, step);
    if (liquidating) {
      exiting.add(name);
      return sellAll(name, t, step);
    }
    return '{"action":"hold"}';
  }

  // Entri basket kedua: tanpa gerbang per aset, bobot sama.
  if (leg >= 2) {
    if (liquidating || step >= TOTAL_STEPS - NO_ENTRY_LAST || pending.get(name)) {
      return '{"action":"hold"}';
    }
    if ((WEIGHTS[name] ?? 0) <= 0 || entered.get(name)) {
      return '{"action":"hold"}';
    }
    const pct = Math.min(WEIGHTS[name], cashPct());
    if (pct >= 20) {
      const d = buy(name, pct, t);
      if (d.includes("buy")) entered.set(name, true);
      return d;
    }
    return '{"action":"hold"}';
  }

  // Entri basket kaki pertama (identik S11).
  if (
    liquidating ||
    step < portfolioCooldownUntil ||
    step >= TOTAL_STEPS - NO_ENTRY_LAST ||
    pending.get(name)
  ) {
    return '{"action":"hold"}';
  }
  if ((WEIGHTS[name] ?? 0) <= 0 || entered.get(name)) {
    return '{"action":"hold"}';
  }
  if (n < INIT_CLOSES) return '{"action":"hold"}';
  const rInit = cl[n - 1] / cl[n - INIT_CLOSES] - 1;
  if (rInit < INIT_SKIP) return '{"action":"hold"}'; // tunda; coba lagi step berikut
  if (n >= 17 && step < INIT_VOL_UNTIL_STEP && vol16(cl) > INIT_VOL_MAX) {
    return '{"action":"hold"}';
  }
  const pct = Math.min(WEIGHTS[name], cashPct());
  if (pct >= 20) {
    const d = buy(name, pct, t);
    if (d.includes("buy")) entered.set(name, true);
    return d;
  }
  return '{"action":"hold"}';
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line: string) => {
  const trimmed = line.trim();
  if (trimmed === "") return;
  process.stdout.write(decide(trimmed) + "\n");
});
