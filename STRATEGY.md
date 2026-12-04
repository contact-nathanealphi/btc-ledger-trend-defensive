# Strategy — ETH Ride Bertahap (build2)

## Ringkasan

Bot memperdagangkan ETH melawan BTC (SOL/RAY tidak diperdagangkan:
ETH punya volatilitas dan drawdown rasio terendah dari tiga aset,
jadi skor `BTC akhir x (1 - worst drawdown)`-nya paling efisien per
unit tren). Turnamen membayar 3 tempat teratas, jadi bot mengejar
ekor kanan: masuk besar lebih awal, tahan melewati kaki tren, dan
kunci keuntungan sebelum fade menggerus skor.

## Aturan

1. **Entri awal 60%** sesudah 33 close ETH, kecuali return 32 step
   terakhir < -1,5% (tren 8 jam sedang turun; tunggu sinyal masuk
   lagi daripada membeli pisau jatuh).
2. **Tambah 30% sekali** bila jeda >= 4 step dan posisi sudah untung
   > 1% atau return 32 step > 2%, dengan close di atas SMA32.
   Eksposur naik hanya sesudah tren terbukti.
3. **Keluar hanya pada break besar**: trailing stop 6% dari close
   tertinggi sejak posisi dibuka (mengetat ke 3,5% bila ekuitas
   >= 1,05), atau close di bawah SMA64 x 0,985.
4. **Kunci bank trailing**: ekuitas pernah mencapai >= 1,05 lalu
   turun 2% dari puncaknya -> keluar semua, jeda 48 step.
5. **Guard portofolio**: drawdown ekuitas >= 4% atau ekuitas
   >= 1,07 -> keluar semua, jeda 32 step.
6. **Masuk lagi** hanya pada high 64 step baru di atas SMA32,
   jeda aset 24 step, maks 3 entri total. Tidak ada entri baru di
   8 step terakhir.
7. **Fallback eligibilitas**: belum ada trade terisi s.d. step 250
   -> beli 20% ETH, jual di baris ETH berikutnya sesudah fill.
   Tanpa satu trade terisi bot tidak bisa mengambil tempat bayar.

## Akuntansi & determinisme

Akuntansi bot-side meniru mesin ledger persis dengan integer BigInt:
spend = floor(ekuitas x pct / 100), fee 0,3% per fill di open candle
berikutnya, order pending diselesaikan di baris berikutnya aset yang
sama, dan order gugur bila aset hilang di step berikutnya
(no_candle). Bot deterministik: tanpa jam dinding, tanpa acak, tanpa
network/file; baris rusak dijawab hold. Dua eksekusi memberi
keputusan identik di tiap baris.

## Validasi build2

- Skor practice (grade lokal mesin eksak): 1,053620 BTC
  (BTC akhir 1,068490, worst drawdown 1,392%, 3 trade), terverifikasi
  identik antara simulasi Python dan bot TypeScript lockstep.
- Uji rezim sintetis (tren, chop, turun, crash-recovery, blowoff,
  bootstrap return practice): varian ini mengungguli varian build1
  (tren-defensif breakout) pada metrik turnamen berbobot rezim di
  tiga basis seed independen, terutama di rezim tren naik.
- Parameter dipilih bulat dan berada di plateau hasil uji sensitivitas
  (ukuran awal 50-70% dan trailing 5-7% memberi hasil setara),
  bukan dioptimasi ke jendela practice.
