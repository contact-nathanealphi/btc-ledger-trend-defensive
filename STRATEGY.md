# Strategy — ETH Ride Penuh Bantalan Profit (build6)

## Ringkasan

Bot memperdagangkan ETH melawan BTC (SOL/RAY tidak diperdagangkan:
ETH punya volatilitas dan drawdown rasio terendah dari tiga aset,
jadi skor `BTC akhir x (1 - worst drawdown)`-nya paling efisien per
unit tren). Turnamen membayar 3 tempat teratas, jadi bot mengejar
ekor kanan: masuk PENUH (100%) lebih awal begitu tren pendek tidak
negatif, tahan melewati kaki tren dengan pita exit yang lebar, dan
kunci keuntungan di level yang cukup tinggi agar ekor kanan tidak
terpotong terlalu dini. Build6 menambahkan bantalan profit pada
guard drawdown: sesudah puncak ekuitas mencapai 1,03, guard
melonggar dari 4% ke 5,5% — pullback di dalam tren yang sudah
untung ditahan lebih lama, sedangkan modal awal tetap dilindungi
guard ketat yang sama. Entri baru juga dilarang pada 32 step
terakhir karena sisa waktu tidak cukup untuk mencapai ambang
podium dan entri telat hanya menambah drawdown.

## Aturan

1. **Entri awal 100%** sesudah 17 close ETH, hanya bila return 16
   step terakhir >= 0. Bila tren 4 jam sedang turun, bot menunggu
   sampai tren pendek berbalik non-negatif daripada membeli pisau
   jatuh. Ukuran penuh dipilih karena ambang podium rezim tren
   menuntut BTC akhir yang tinggi sesudah suku drawdown; kas yang
   menganggur 10% terbukti memangkas sebagian besar peluang ekor
   kanan di uji rezim.
2. **Tambah 30% sekali** bila jeda >= 4 step dan posisi sudah untung
   > 1% atau return 32 step > 2%, dengan close di atas SMA32.
   Pada eksposur penuh tambah ini umumnya tidak terjangkau kas;
   aturan tetap ada untuk jalur fallback.
3. **Keluar hanya pada break besar**: trailing stop 6% dari close
   tertinggi sejak posisi dibuka (mengetat ke 3,5% bila ekuitas
   >= 1,05), atau close di bawah SMA64 x 0,975. Pita 0,975 (lebih
   lebar dari 0,985) menahan posisi melewati pullback 1–2% di kaki
   tren tanpa keluar-masuk yang membakar fee.
4. **Kunci bank trailing**: ekuitas pernah mencapai >= 1,10 lalu
   turun 4% dari puncaknya -> keluar semua, jeda 48 step.
5. **Guard portofolio berbantalan profit**: drawdown ekuitas
   >= 4% (atau >= 5,5% bila puncak ekuitas pernah >= 1,03) atau
   ekuitas >= 1,09 -> keluar semua, jeda 32 step.
6. **Masuk lagi** hanya pada high 64 step baru di atas SMA32,
   jeda aset 24 step, maks 3 entri total. Tidak ada entri baru di
   32 step terakhir.
7. **Fallback eligibilitas**: belum ada trade terisi s.d. step 250
   -> beli 20% ETH, jual di baris ETH berikutnya sesudah fill.
   Tanpa satu trade terisi bot tidak bisa mengambil tempat bayar.

## Akuntansi & determinisme

Akuntansi bot-side meniru mesin ledger persis dengan integer BigInt:
spend = floor(ekuitas x pct / 100), fee 0,3% per fill di open candle
berikutnya, order pending diselesaikan di baris berikutnya aset yang
sama, dan order gugur bila aset hilang di step berikutnya
(no_candle). Jumlah jual meniru rumus mesin
`floor(ekuitas x 10^12 / close terakhir)` sehingga debu posisi
akibat pembulatan sama persis dengan mesin. Bot deterministik:
tanpa jam dinding, tanpa acak, tanpa network/file; baris rusak
dijawab hold. Dua eksekusi memberi keputusan identik di tiap baris.

## Validasi build6

- Skor practice (mesin eksak, terverifikasi identik simulasi Python
  dan bot TypeScript lockstep 0 mismatch di 72 jalur sintetis):
  1,071944 BTC (BTC akhir 1,089936, worst drawdown 1,651%,
  3 trade) — identik dengan build5 karena bantalan profit tidak
  terpicu di jalur practice. Practice hanya diagnostik; skor yang
  membayar adalah replay sesudah entri tutup.
- Uji upgrade: 24 kandidat satu-ide di-screen di basis seed segar,
  11 kombo dikonfirmasi di dua basis seed independen, 8 kandidat
  struktural di-screen, 10 kombo bantalan dikonfirmasi di dua basis
  segar berikutnya, dan 6 stack final di dua basis segar terakhir
  (n=300 per rezim per basis). Varian ini mengungguli build5 E22
  di metrik turnamen berbobot rezim pada keempat basis konfirmasi
  segar: selisih per basis +0,008/+0,014/+0,010/+0,013, pooled
  +0,011 di dua putaran independen (CI95 bootstrap berpasangan
  [+0,008, +0,014] di keduanya), dengan DD p90 hanya +0,37–0,44
  poin persentase di atas E22 dan peluang podium rezim bootstrap
  tidak pernah lebih rendah.
- Gain terkonsentrasi di rezim campuran (regime +0,05–0,07
  peluang podium) dan crash-recovery — persis jalur tempat guard
  4% lama melikuidasi posisi yang masih di dalam tren sesudah
  pullback. Tuas lain yang diuji dan ditolak: entri aset pemimpin
  multi-aset (−0,036), entri breakout (−0,015), bank 1,12/1,15
  (−0,03), bank parsial (−0,015), guard datar 5% (gain lebih
  besar tetapi DD p90 +0,9 poin, melewati batas risiko).
