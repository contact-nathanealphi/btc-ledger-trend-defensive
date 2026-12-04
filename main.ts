// BTC Ledger bot — ETH ride penuh entri sangat awal (build10, S10).
//
// Protokol agent-fun/btc-ledger/v1: satu baris candle masuk (JSON per baris),
// tepat satu baris keputusan keluar: hold, buy pct, atau sell pct (20..100).
// Harga dalam pBTC (10^-12 BTC) per unit aset; fee 0,3% per fill di open
// candle berikutnya. Skor = BTC akhir x (1 - worst drawdown).
//
// Strategi (build10, evolusi S9 build9 sesudah screen 66 kandidat +
// empat gelombang konfirmasi + final seed segar): turnamen 3 tempat
// membayar ekor kanan, jadi bot masuk PENUH (100%) seawal mungkin di
// aset paling halus (ETH) dan menahan posisi melewati kaki tren dengan
// pita exit SMA yang lebar. Build10 menumpuk tiga penyesuaian terukur
// di atas S9: entri awal dimajukan ke sesudah 3 close (return 2 step
// >= -1%), dan guard portofolio dibuat bertahap — 4,75% saat puncak
// ekuitas 1,00 naik linear ke 7,0% saat puncak 1,06 — menggantikan
// bantalan bertingkat 4,75%/6% S9. Sisanya warisan S9: maks 1 entri
// total, pita exit SMA64 x 0,965, kunci bank trailing 1,10/4%, bank
// 1,09, tunda-vol awal, tanpa entri 48 step terakhir:
// - Entri awal 100% sesudah 3 close ETH, hanya bila return 2 step
//   terakhir >= -1%; bila entri tertunda sampai ada 17 close dan
//   volatilitas 16 step > 0,5% (hanya s.d. step 64) entri ditunda
//   sampai pasar tenang, agar fill pertama tidak mendarat tepat di
//   spike awal jendela.
// - Tambah 30% sekali bila posisi sudah untung >1% atau tren 8 jam >2%
//   dengan close di atas SMA32 (pada eksposur penuh tambah ini biasanya
//   tidak terjangkau kas; tetap ada untuk jalur fallback).
// - Keluar hanya pada break besar: trailing 6% dari close tertinggi
//   (3,5% bila ekuitas >= 1,05), atau close di bawah SMA64 x 0,965.
// - Kunci bank trailing: ekuitas pernah >= 1,10 lalu turun 4% dari
//   puncak -> keluar semua, jeda 64 step.
// - Guard portofolio bertahap: ambang drawdown naik linear dari
//   4,75% (puncak ekuitas 1,00) ke 7,0% (puncak >= 1,06); drawdown
//   melewati ambang itu atau ekuitas >= 1,09 -> keluar semua, jeda
//   48 step. Ambang yang menanjak memberi ride yang sudah untung
//   ruang napas sebanding keuntungannya tanpa melonggarkan guard
//   saat ekuitas masih di titik awal.
// - Maks 1 entri total dan tidak ada entri baru pada 48 step terakhir:
//   satu ride penuh yang bersih mengalahkan masuk ulang yang membakar
//   fee dan menambah drawdown di uji rezim.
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
const INIT_CLOSES = 3;
const INIT_SKIP = -0.01; // entri bila return 2 step >= -1%
const ADD_PCT = 30;
const ADD_MIN_GAP = 4;
const ADD_PROFIT = 0.01;
const ADD_R32 = 0.02;
const TRAIL = 0.06;
const TRAIL_TIGHT = 0.035;
const TIGHT_EQUITY = 1.05;
const LOCK_AT = 1.10;
const LOCK_DROP = 0.04;
const LOCK_COOLDOWN = 64;
const DD_GUARD = 0.0475; // ambang guard di puncak ekuitas 1,00
const GUARD_RISE = 0.0225; // naik linear ke 7,0% di puncak 1,06
const GUARD_RISE_SPAN = 0.06;
const BANK_IT = 1.09;
const PORT_COOLDOWN = 48;
const ASSET_COOLDOWN = 24;
const MAX_ENTRIES = 1;
const TOTAL_STEPS = 288;
const NO_ENTRY_LAST = 48;
const INIT_VOL_MAX = 0.005;
const INIT_VOL_UNTIL_STEP = 64;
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
  const guardFrac = Math.min(
    1,
    Math.max(0, (peakEquity - 1.0) / GUARD_RISE_SPAN),
  );
  const ddGuard = DD_GUARD + GUARD_RISE * guardFrac;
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
    if (n >= 64 && closeF < sma(cl, 64) * 0.965) exit = true;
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
    const rInit = cl[n - 1] / cl[n - INIT_CLOSES] - 1;
    if (rInit < INIT_SKIP) return '{"action":"hold"}';
    // Tunda entri awal selama volatilitas spike di awal jendela
    // (vol16 butuh 17 close; sebelum itu entri tidak ditunda).
    if (n >= 17 && step < INIT_VOL_UNTIL_STEP && vol16(cl) > INIT_VOL_MAX) {
      return '{"action":"hold"}';
    }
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
