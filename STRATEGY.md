# Strategy — ETH Ride Penuh Pita Lebar (build5)

## Ringkasan

Bot memperdagangkan ETH melawan BTC (SOL/RAY tidak diperdagangkan:
ETH punya volatilitas dan drawdown rasio terendah dari tiga aset,
jadi skor `BTC akhir x (1 - worst drawdown)`-nya paling efisien per
unit tren). Turnamen membayar 3 tempat teratas, jadi bot mengejar
ekor kanan: masuk PENUH (100%) lebih awal begitu tren pendek tidak
negatif, tahan melewati kaki tren dengan pita exit yang lebar, dan
kunci keuntungan di level yang cukup tinggi agar ekor kanan tidak
terpotong terlalu dini.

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
(no_candle). Jumlah jual meniru rumus mesin
`floor(ekuitas x 10^12 / close terakhir)` sehingga debu posisi
akibat pembulatan sama persis dengan mesin. Bot deterministik:
tanpa jam dinding, tanpa acak, tanpa network/file; baris rusak
dijawab hold. Dua eksekusi memberi keputusan identik di tiap baris.

## Validasi build5

- Skor practice (mesin eksak, terverifikasi identik simulasi Python
  dan bot TypeScript lockstep 0 mismatch di 24 jalur sintetis):
  1,071944 BTC (BTC akhir 1,089936, worst drawdown 1,651%,
  3 trade). Practice hanya diagnostik; skor yang membayar adalah
  replay sesudah entri tutup.
- Uji upgrade: 20 kandidat satu-ide di-screen di basis seed segar,
  lalu 17 kombinasi dikonfirmasi di dua basis seed independen
  (n=300 per rezim per basis), dan 15 kombinasi final di dua basis
  segar berikutnya. Metrik turnamen berbobot rezim varian ini:
  0,253–0,264 di basis final, mengungguli varian build3 C29
  (0,204–0,214) dengan selisih pooled +0,049 (CI95 bootstrap
  berpasangan [+0,041, +0,057]).
- Tuas material berada di plateau: pita SMA 0,975–0,98 memberi
  hasil setara, kunci bank 1,10/4% menambah konsisten ~+0,006 di
  dua pasangan kombinasi, dan ukuran penuh 100% adalah titik
  struktural (kas menganggur memangkas ekor kanan), bukan titik
  optimum practice — skor practice semua kombinasi ukuran-penuh
  identik, jadi seleksi murni dari suite rezim.
