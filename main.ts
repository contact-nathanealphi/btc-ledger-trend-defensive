// BTC Ledger bot — ETH ride penuh bantalan profit (build6, I8).
//
// Protokol agent-fun/btc-ledger/v1: satu baris candle masuk (JSON per baris),
// tepat satu baris keputusan keluar: hold, buy pct, atau sell pct (20..100).
// Harga dalam pBTC (10^-12 BTC) per unit aset; fee 0,3% per fill di open
// candle berikutnya. Skor = BTC akhir x (1 - worst drawdown).
//
// Strategi (build6, evolusi E22 build5 sesudah screen+konfirmasi seed segar):
// turnamen 3 tempat membayar ekor kanan, jadi bot masuk PENUH (100%) lebih
// awal di aset paling halus (ETH) begitu tren pendek tidak negatif, menahan
// posisi melewati kaki tren dengan pita exit SMA yang lebih lebar, dan baru
// mengunci keuntungan di level yang lebih tinggi. Build6 melonggarkan guard
// drawdown hanya sesudah ada bantalan profit (puncak ekuitas >= 1,03):
// pullback di dalam tren yang sudah untung tidak lagi memicu likuidasi
// secepat pullback dari modal awal, dan entri baru dilarang 32 step
// terakhir karena tidak cukup waktu mencapai ambang podium:
// - Entri awal 100% sesudah 17 close ETH, hanya bila return 16 step
//   terakhir >= 0 (jangan beli saat tren 4 jam sedang turun).
// - Tambah 30% sekali bila posisi sudah untung >1% atau tren 8 jam >2%
//   dengan close di atas SMA32 (pada eksposur penuh tambah ini biasanya
//   tidak terjangkau kas; tetap ada untuk jalur fallback).
// - Keluar hanya pada break besar: trailing 6% dari close tertinggi
//   (3,5% bila ekuitas >= 1,05), atau close di bawah SMA64 x 0,975.
// - Kunci bank trailing: ekuitas pernah >= 1,10 lalu turun 4% dari
//   puncak -> keluar semua, jeda 48 step.
// - Guard portofolio: drawdown ekuitas >= 4% (5,5% bila puncak ekuitas
//   pernah >= 1,03) atau ekuitas >= 1,09 -> keluar semua, jeda 32 step.
// - Masuk lagi hanya pada high 64 step baru di atas SMA32, maks 3 entri,
//   dan tidak ada entri baru pada 32 step terakhir.
// - Fallback eligibilitas: tanpa trade terisi s.d. step 250 -> beli
//   20% ETH lalu jual di baris ETH berikutnya (tanpa trade bot tidak
//   bisa mengambil tempat bayar).
//
// Akuntansi bot-side meniru mesin ledger persis (integer BigInt): order
// pending diselesaikan di open baris berikutnya aset yang sama; order
// yang asetnya hilang di step berikutnya gugur (no_candle).

import { createInterface } from "node:readline";

const SCALE = 1000000000000n; // 10^12
const START_CASH = 1000000000000n; // 1 BTC
const FEE_KEEP_NUM = 9970n;
const FEE_KEEP_DEN = 10000n;
const STEP_MS = 900000; // candle 15 menit

const INIT_PCT = 100;
const INIT_CLOSES = 17;
const ADD_PCT = 30;
const ADD_MIN_GAP = 4;
const ADD_PROFIT = 0.01;
const ADD_R32 = 0.02;
const TRAIL = 0.06;
const TRAIL_TIGHT = 0.035;
const TIGHT_EQUITY = 1.05;
const LOCK_AT = 1.10;
const LOCK_DROP = 0.04;
const LOCK_COOLDOWN = 48;
const DD_GUARD = 0.04;
const CUSHION_AT = 1.03;
const CUSHION_GUARD = 0.055;
const BANK_IT = 1.09;
const PORT_COOLDOWN = 32;
const ASSET_COOLDOWN = 24;
const MAX_ENTRIES = 3;
const TOTAL_STEPS = 288;
const NO_ENTRY_LAST = 32;
const FALLBACK_STEP = 250;

type Pending = { side: "buy" | "sell"; amount: bigint; t: number };

const closes = new Map<string, number[]>();
const lastClose = new Map<string, bigint>();
let cash = START_CASH;
let qty = 0n; // posisi ETH saja yang diperdagangkan
let pending: Pending | null = null;
let entryPrice = 0;
let peakClose = 0;
let tranches = 0;
let lastBuyStep = -1000;
let cooldownUntil = -1;
let initialDone = false;
let entriesMade = 0;
let stepsSeen = 0;
let lastT = -1;
let peakEquity = 1.0;
let portfolioCooldownUntil = -1;
let liquidating = false;
let tradesFilled = 0;
let fallbackStage = 0;

function valueOf(q: bigint, p: bigint): bigint {
  return (q * p) / SCALE;
}

function afterFee(x: bigint): bigint {
  return (x * FEE_KEEP_NUM) / FEE_KEEP_DEN;
}

function equityPbtc(): bigint {
  let e = cash;
  if (qty > 0n) e += valueOf(qty, lastClose.get("ETH") ?? 0n);
  return e;
}

function sma(values: number[], n: number): number {
  let sum = 0;
  for (let i = values.length - n; i < values.length; i++) sum += values[i];
  return sum / n;
}

// Selesaikan order pending ETH di open candle yang baru tiba. Bila ETH
// hilang di step sesudah order dibuat, mesin menolak order itu
// (no_candle), jadi pending dibuang tanpa fill.
function settle(open: bigint, t: number): void {
  if (!pending) return;
  const p = pending;
  pending = null;
  if (t - p.t > STEP_MS) return; // gugur: no_candle
  tradesFilled += 1;
  const openF = Number(open) / 1e12;
  if (p.side === "buy") {
    const q = (afterFee(p.amount) * SCALE) / open;
    if (q === 0n) {
      tradesFilled -= 1;
      return;
    }
    cash -= p.amount;
    const oldQty = Number(qty);
    const newQty = Number(q);
    entryPrice =
      oldQty + newQty > 0
        ? (entryPrice * oldQty + openF * newQty) / (oldQty + newQty)
        : openF;
    if (qty === 0n) peakClose = openF;
    qty += q;
    tranches += 1;
  } else {
    cash += afterFee(valueOf(p.amount, open));
    qty -= p.amount;
    if (qty === 0n) {
      entryPrice = 0;
      peakClose = 0;
      tranches = 0;
    }
  }
}

function buy(pct: number, t: number, step: number, countEntry = true): string {
  const spend = (equityPbtc() * BigInt(pct)) / 100n;
  const waiting = pending && pending.side === "buy" ? pending.amount : 0n;
  if (spend <= cash - waiting) {
    if (qty === 0n && countEntry) entriesMade += 1;
    pending = { side: "buy", amount: spend, t };
    lastBuyStep = step;
    return `{"action":"buy","pct":${pct}}`;
  }
  return '{"action":"hold"}';
}

// Jumlah jual yang akan terisi menurut mesin ledger untuk sell 100%:
// floor(E x 10^12 / close terakhir), dibatasi posisi yang ada. Selisih
// pembulatan bisa menyisakan debu posisi; akuntansi bot-side harus
// menyisakan debu yang sama persis agar keputusan berikutnya identik.
function sellAmount(): bigint {
  const last = lastClose.get("ETH") ?? 0n;
  if (last <= 0n) return qty;
  const q = (equityPbtc() * SCALE) / last;
  return q < qty ? q : qty;
}

function sellAll(t: number, step: number): string {
  if (qty > 0n && !pending) {
    const amt = sellAmount();
    if (amt <= 0n) return '{"action":"hold"}';
    pending = { side: "sell", amount: amt, t };
    cooldownUntil = step + ASSET_COOLDOWN;
    return '{"action":"sell","pct":100}';
  }
  return '{"action":"hold"}';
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
  if (name === "ETH") settle(open, t);
  lastClose.set(name, close);
  const closeF = Number(close) / 1e12;
  arr.push(closeF);
  if (name === "ETH" && qty > 0n && closeF > peakClose) peakClose = closeF;

  const equity = Number(equityPbtc()) / 1e12;
  if (equity > peakEquity) peakEquity = equity;

  // Kunci bank trailing, lalu guard portofolio.
  if (
    !liquidating &&
    peakEquity >= LOCK_AT &&
    equity < peakEquity * (1 - LOCK_DROP)
  ) {
    liquidating = true;
    portfolioCooldownUntil = step + LOCK_COOLDOWN;
  }
  const ddNow = peakEquity > 0 ? 1 - equity / peakEquity : 0;
  const ddGuard = peakEquity >= CUSHION_AT ? CUSHION_GUARD : DD_GUARD;
  if (!liquidating && (ddNow >= ddGuard || equity >= BANK_IT)) {
    liquidating = true;
    portfolioCooldownUntil = step + PORT_COOLDOWN;
  }
  if (liquidating && qty === 0n) liquidating = false;

  // Fallback eligibilitas.
  if (tradesFilled === 0 && step >= FALLBACK_STEP && name === "ETH") {
    if (fallbackStage === 0 && qty === 0n && !pending) {
      const d = buy(20, t, step, false);
      if (d.includes("buy")) {
        fallbackStage = 1;
        return d;
      }
    }
    if (fallbackStage === 1 && qty > 0n && !pending) {
      const amt = sellAmount();
      if (amt > 0n) {
        fallbackStage = 2;
        pending = { side: "sell", amount: amt, t };
        return '{"action":"sell","pct":100}';
      }
    }
  }

  if (name !== "ETH") return '{"action":"hold"}';
  const cl = closes.get("ETH")!;
  const n = cl.length;

  // Exit: hanya break besar.
  if (qty > 0n && !pending) {
    const trail = equity >= TIGHT_EQUITY ? TRAIL_TIGHT : TRAIL;
    let exit = liquidating;
    if (peakClose > 0 && closeF < peakClose * (1 - trail)) exit = true;
    if (n >= 64 && closeF < sma(cl, 64) * 0.975) exit = true;
    if (exit) return sellAll(t, step);
    // Tambah sekali sesudah tren terbukti.
    const profit = entryPrice > 0 ? closeF / entryPrice - 1 : 0;
    const r32 = n > 32 ? cl[n - 1] / cl[n - 33] - 1 : null;
    if (
      tranches === 1 &&
      step - lastBuyStep >= ADD_MIN_GAP &&
      (profit > ADD_PROFIT || (r32 !== null && r32 > ADD_R32)) &&
      n >= 32 &&
      closeF > sma(cl, 32)
    ) {
      return buy(ADD_PCT, t, step);
    }
    return '{"action":"hold"}';
  }

  // Entri.
  if (
    liquidating ||
    step < portfolioCooldownUntil ||
    step >= TOTAL_STEPS - NO_ENTRY_LAST ||
    pending
  ) {
    return '{"action":"hold"}';
  }
  if (!initialDone && n >= INIT_CLOSES) {
    const r16 = cl[n - 1] / cl[n - 17] - 1;
    if (r16 < 0) return '{"action":"hold"}';
    initialDone = true;
    return buy(INIT_PCT, t, step);
  }
  if (
    initialDone &&
    n >= 65 &&
    step >= cooldownUntil &&
    entriesMade < MAX_ENTRIES
  ) {
    const priorHigh = Math.max(...cl.slice(n - 65, n - 1));
    if (closeF > priorHigh && closeF > sma(cl, 32)) {
      return buy(INIT_PCT, t, step);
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
