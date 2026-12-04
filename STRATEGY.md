# Strategy — ETH Ride Awal Terfilter Tren (build3)

## Ringkasan

Bot memperdagangkan ETH melawan BTC (SOL/RAY tidak diperdagangkan:
ETH punya volatilitas dan drawdown rasio terendah dari tiga aset,
jadi skor `BTC akhir x (1 - worst drawdown)`-nya paling efisien per
unit tren). Turnamen membayar 3 tempat teratas, jadi bot mengejar
ekor kanan: masuk besar lebih awal begitu tren pendek tidak negatif,
tahan melewati kaki tren, dan kunci keuntungan di level yang cukup
tinggi agar ekor kanan tidak terpotong terlalu dini.

## Aturan

1. **Entri awal 60%** sesudah 17 close ETH, hanya bila return 16 step
   terakhir >= 0. Bila tren 4 jam sedang turun, bot menunggu sampai
   tren pendek berbalik non-negatif daripada membeli pisau jatuh.
2. **Tambah 30% sekali** bila jeda >= 4 step dan posisi sudah untung
   > 1% atau return 32 step > 2%, dengan close di atas SMA32.
   Eksposur naik hanya sesudah tren terbukti.
3. **Keluar hanya pada break besar**: trailing stop 6% dari close
   tertinggi sejak posisi dibuka (mengetat ke 3,5% bila ekuitas
   >= 1,05), atau close di bawah SMA64 x 0,985.
4. **Kunci bank trailing**: ekuitas pernah mencapai >= 1,07 lalu
   turun 3% dari puncaknya -> keluar semua, jeda 48 step.
5. **Guard portofolio**: drawdown ekuitas >= 4% atau ekuitas
   >= 1,09 -> keluar semua, jeda 32 step.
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

## Validasi build3

- Skor practice (mesin eksak, terverifikasi identik simulasi Python
  dan bot TypeScript lockstep): 1,052089 BTC (BTC akhir 1,069701,
  worst drawdown 1,646%, 2 trade).
- Uji robustness: varian ini dipilih sesudah screen 12 kandidat +
  sensitivitas satu-satu + dua putaran konfirmasi di basis seed yang
  belum pernah dipakai seleksi (n=300 per rezim per putaran). Metrik
  turnamen berbobot rezim: 0,194–0,206 di dua basis konfirmasi,
  mengungguli varian build2 (0,163–0,165) dengan selisih CI95 tidak
  menyentuh nol, dan jauh di atas varian build1 (0,062).
- Parameter berada di plateau hasil uji sensitivitas (ukuran awal
  50–85% dan trailing 4–8% memberi hasil setara); tiga tuas yang
  material — filter tren entri awal, level bank 1,09, kunci bank
  1,07/3% — dipilih dari plateau-nya, bukan titik optimum practice.
