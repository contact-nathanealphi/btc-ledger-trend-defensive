# Strategy — ETH Ride Penuh Entri Sangat Awal (build10)

## Ringkasan

Bot memperdagangkan ETH melawan BTC (SOL/RAY tidak diperdagangkan:
ETH punya volatilitas dan drawdown rasio terendah dari tiga aset,
jadi skor `BTC akhir x (1 - worst drawdown)`-nya paling efisien per
unit tren). Turnamen membayar 3 tempat teratas, jadi bot mengejar
ekor kanan: masuk PENUH (100%) seawal mungkin, tahan melewati kaki
tren dengan pita exit yang lebar, dan kunci keuntungan di level yang
cukup tinggi agar ekor kanan tidak terpotong terlalu dini. Build10
menumpuk tiga penyesuaian terukur di atas S9 build9: entri awal
dimajukan ke sesudah 3 close (return 2 step >= -1%), ambang skip
dilonggarkan ke -1%, dan guard portofolio dibuat bertahap — ambang
drawdown naik linear dari 4,75% di puncak ekuitas 1,00 ke 7,0% di
puncak 1,06 — menggantikan bantalan bertingkat 4,75%/6% S9.
Masing-masing penyesuaian terukur kecil; ditumpuk, gain-nya sinergis
di uji rezim dan menembus bar +0,02 di putaran konfirmasi.

## Aturan

1. **Entri awal 100%** sesudah 3 close ETH, hanya bila return 2 step
   terakhir >= -1%. Bila entri tertunda sampai sudah ada 17 close dan
   volatilitas 16 step (simpangan baku populasi return log) > 0,5% di
   awal jendela (s.d. step 64), entri ditunda sampai pasar tenang
   agar fill pertama tidak mendarat tepat di lonjakan sesaat. Entri
   sangat awal dipilih karena ambang podium rezim tren menuntut BTC
   akhir yang tinggi sesudah suku drawdown; setiap step kas
   menganggur di awal jendela terbukti memangkas peluang ekor kanan
   di uji rezim (memajukan entri dari 13 ke 3 close adalah tuas
   tunggal terkuat build10).
2. **Tambah 30% sekali** bila jeda >= 4 step dan posisi sudah untung
   > 1% atau return 32 step > 2%, dengan close di atas SMA32.
   Pada eksposur penuh tambah ini umumnya tidak terjangkau kas;
   aturan tetap ada untuk jalur fallback.
3. **Keluar hanya pada break besar**: trailing stop 6% dari close
   tertinggi sejak posisi dibuka (mengetat ke 3,5% bila ekuitas
   >= 1,05), atau close di bawah SMA64 x 0,965. Pita 0,965 menahan
   posisi melewati pullback 1–3% di kaki tren tanpa keluar-masuk
   yang membakar fee.
4. **Kunci bank trailing**: ekuitas pernah mencapai >= 1,10 lalu
   turun 4% dari puncaknya -> keluar semua, jeda 64 step.
5. **Guard portofolio bertahap**: ambang drawdown = 4,75% +
   2,25 poin x fraksi kenaikan puncak ekuitas dari 1,00 ke 1,06
   (jadi 7,0% sesudah puncak >= 1,06); drawdown melewati ambang itu
   atau ekuitas >= 1,09 -> keluar semua, jeda 48 step. Ambang yang
   menanjak memberi ride yang sudah untung ruang napas sebanding
   keuntungannya — pullback di dalam tren yang menguntungkan tidak
   memicu likuidasi — tanpa melonggarkan guard saat ekuitas masih
   di titik awal, tempat drawdown paling mahal bagi skor.
6. **Maks 1 entri total** dan tidak ada entri baru pada 48 step
   terakhir. Satu ride penuh yang bersih mengalahkan masuk ulang:
   entri kedua sesudah exit membayar fee dua kali dan menambah
   drawdown tanpa menambah peluang podium yang berarti di uji
   rezim, dan sisa waktu di ekor jendela tidak cukup untuk
   mencapai ambang podium.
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

## Validasi build10

- Skor practice (mesin eksak, terverifikasi identik simulasi Python
  dan bot TypeScript lockstep 0 mismatch di 72 jalur sintetis):
  1,070988 BTC (BTC akhir 1,088213, worst drawdown 1,583%, 3 trade).
  Practice hanya diagnostik — skor yang membayar adalah replay
  sesudah entri tutup, dan di metrik itulah varian ini unggul.
- Uji upgrade: 66 kandidat di-screen di dua basis seed segar
  (n=100 per rezim per basis), finalis dan stack-nya dikonfirmasi
  di empat gelombang di dua basis segar berikutnya (n=300), dan
  5 kandidat lolos bar diuji di dua basis final segar terakhir
  (n=300). Varian ini mengungguli S9 di metrik turnamen berbobot
  rezim: selisih pooled +0,0226 (CI95 bootstrap berpasangan
  [+0,0167, +0,0282]) di putaran konfirmasi — menembus bar +0,02 —
  dan +0,0155 (CI95 [+0,0089, +0,0218]) di putaran final segar,
  dengan DD p90 +0,40–0,42 poin persentase di atas S9 (di bawah
  batas risiko +0,5 poin) dan selisih positif di ketiga
  pembobotan rezim alternatif (rata/tren/chop).
- Gain bersifat sinergis: entri 3 close sendiri +0,017, guard
  bertahap sendiri +0,002, tetapi digabung dengan skip -1%
  menjadi +0,022–0,023. Tuas lain yang diuji dan ditolak:
  re-entry pemulihan/untung/reclaim (-0,005 s.d. -0,012), kunci
  akhir jendela (-0,05 s.d. -0,06), de-risk parsial saat DD
  (-0,053), guard-ketat awal (-0,005), bank 1,08/1,10/1,12
  (-0,01 s.d. -0,03), piramida 85+12 (-0,075), entri 15 close
  (-0,002), maks 2 entri (-0,004).
