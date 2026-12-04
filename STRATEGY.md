# Strategy — ETH Ride Penuh Stack Bantalan (build8)

## Ringkasan

Bot memperdagangkan ETH melawan BTC (SOL/RAY tidak diperdagangkan:
ETH punya volatilitas dan drawdown rasio terendah dari tiga aset,
jadi skor `BTC akhir x (1 - worst drawdown)`-nya paling efisien per
unit tren). Turnamen membayar 3 tempat teratas, jadi bot mengejar
ekor kanan: masuk PENUH (100%) lebih awal begitu tren pendek tidak
negatif, tahan melewati kaki tren dengan pita exit yang lebar, dan
kunci keuntungan di level yang cukup tinggi agar ekor kanan tidak
terpotong terlalu dini. Build8 menumpuk empat tuas patuh-drawdown di
atas bantalan profit build6: guard dasar 4,5% dengan bantalan 6%
sesudah puncak ekuitas mencapai 1,03, jeda portofolio yang lebih
panjang sesudah likuidasi, maks 2 entri total, tanpa entri baru pada
48 step terakhir, dan entri awal yang ditunda selama volatilitas
16 step masih di atas 0,5% di awal jendela. Masing-masing tuas
terukur kecil-positif sendiri; ditumpuk, gain-nya aditif tanpa
melanggar batas drawdown.

## Aturan

1. **Entri awal 100%** sesudah 17 close ETH, hanya bila return 16
   step terakhir >= 0 dan volatilitas 16 step (simpangan baku
   populasi return log) <= 0,5%. Bila tren 4 jam sedang turun, bot
   menunggu sampai tren pendek berbalik non-negatif daripada membeli
   pisau jatuh; bila volatilitas awal jendela sedang spike (s.d.
   step 64), entri ditunda sampai pasar tenang agar fill pertama
   tidak mendarat tepat di lonjakan sesaat. Ukuran penuh dipilih
   karena ambang podium rezim tren menuntut BTC akhir yang tinggi
   sesudah suku drawdown; kas yang menganggur terbukti memangkas
   sebagian besar peluang ekor kanan di uji rezim.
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
   turun 4% dari puncaknya -> keluar semua, jeda 64 step.
5. **Guard portofolio berbantalan profit**: drawdown ekuitas
   >= 4,5% (atau >= 6% bila puncak ekuitas pernah >= 1,03) atau
   ekuitas >= 1,09 -> keluar semua, jeda 48 step. Guard dasar
   4,5% memberi ruang napas ekstra dibanding 4% tanpa biaya
   drawdown berarti, dan bantalan 6% menahan pullback di dalam
   tren yang sudah untung lebih lama lagi; jeda 48 step sesudah
   likuidasi mencegah masuk kembali ke pasar yang baru saja
   memaksa keluar.
6. **Masuk lagi** hanya pada high 64 step baru di atas SMA32,
   jeda aset 24 step, maks 2 entri total. Tidak ada entri baru di
   48 step terakhir: sisa waktu tidak cukup untuk mencapai ambang
   podium dan entri telat hanya menambah drawdown.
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

## Validasi build8

- Skor practice (mesin eksak, terverifikasi identik simulasi Python
  dan bot TypeScript lockstep 0 mismatch di 72 jalur sintetis,
  mekanisme stack aktif di 31/48 jalur stress): 1,071944 BTC
  (BTC akhir 1,089936, worst drawdown 1,651%, 3 trade) — identik
  dengan build6 karena tuas stack tidak terpicu di jalur practice.
  Practice hanya diagnostik; skor yang membayar adalah replay
  sesudah entri tutup.
- Uji upgrade: 32 kandidat di-screen di dua basis seed segar
  (n=100 per rezim per basis), 8 finalis + 21 stack dikonfirmasi
  di dua basis segar berikutnya (n=300), dan 5 kandidat lolos bar
  diuji di dua basis final segar terakhir (n=300). Varian ini
  mengungguli build6 I8 di metrik turnamen berbobot rezim pada
  keempat basis konfirmasi+final segar: selisih pooled +0,0097
  (CI95 bootstrap berpasangan [+0,0055, +0,0137]) di putaran
  konfirmasi dan +0,0105 (CI95 [+0,0071, +0,0139]) di putaran
  final, dengan DD p90 hanya +0,21–0,25 poin persentase di atas
  I8 (di bawah batas risiko +0,5 poin) dan selisih positif di
  ketiga pembobotan rezim alternatif (rata/tren/chop).
- Gain bersifat aditif dari tuas kecil: guard 4,5%+bantalan 6%
  menyumbang bagian terbesar, jeda panjang dan batas 2 entri
  menambah sisanya, tunda-entri-vol dan tanpa-entri-48 menutup
  ekor. Tuas lain yang diuji dan ditolak: kunci posisi di akhir
  jendela (−0,03 s.d. −0,05), de-risk parsial saat drawdown
  (−0,04), piramida 80+15/85+12/90+8 (−0,05 s.d. −0,08, DD p90
  naik 3,7–5,9 poin), guard skala-vol (−0,012), diversifikasi
  awal ETH/SOL (±0,000 dengan DD lebih rendah tetapi tanpa gain
  podium), guard Dmax ber-cap 5% (+0,005 tetapi DD p90 +0,55
  poin, melewati batas risiko).
