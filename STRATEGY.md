# Strategy — ETH Ride Penuh Satu Entri Awal (build9)

## Ringkasan

Bot memperdagangkan ETH melawan BTC (SOL/RAY tidak diperdagangkan:
ETH punya volatilitas dan drawdown rasio terendah dari tiga aset,
jadi skor `BTC akhir x (1 - worst drawdown)`-nya paling efisien per
unit tren). Turnamen membayar 3 tempat teratas, jadi bot mengejar
ekor kanan: masuk PENUH (100%) lebih awal begitu tren pendek tidak
negatif, tahan melewati kaki tren dengan pita exit yang lebar, dan
kunci keuntungan di level yang cukup tinggi agar ekor kanan tidak
terpotong terlalu dini. Build9 menumpuk empat penyesuaian terukur di
atas stack bantalan build8: entri awal dimajukan ke sesudah 13 close
(return 12 step >= 0), maks 1 entri total (satu ride penuh tanpa
masuk ulang), pita exit SMA64 x 0,965 yang lebih sabar melewati
pullback, dan guard dasar 4,75% dengan bantalan 6% sesudah puncak
ekuitas mencapai 1,03. Masing-masing penyesuaian terukur kecil;
ditumpuk, gain-nya sinergis di uji rezim.

## Aturan

1. **Entri awal 100%** sesudah 13 close ETH, hanya bila return 12
   step terakhir >= 0. Bila sudah ada 17 close dan volatilitas 16
   step (simpangan baku populasi return log) > 0,5% di awal jendela
   (s.d. step 64), entri ditunda sampai pasar tenang agar fill
   pertama tidak mendarat tepat di lonjakan sesaat. Ukuran penuh dan
   entri lebih awal dipilih karena ambang podium rezim tren menuntut
   BTC akhir yang tinggi sesudah suku drawdown; kas yang menganggur
   dan entri yang terlambat terbukti memangkas peluang ekor kanan.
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
5. **Guard portofolio berbantalan profit**: drawdown ekuitas
   >= 4,75% (atau >= 6% bila puncak ekuitas pernah >= 1,03) atau
   ekuitas >= 1,09 -> keluar semua, jeda 48 step. Guard dasar
   4,75% memberi ruang napas ekstra dibanding 4,5% tanpa biaya
   drawdown berarti, dan bantalan 6% menahan pullback di dalam
   tren yang sudah untung lebih lama lagi.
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

## Validasi build9

- Skor practice (mesin eksak, terverifikasi identik simulasi Python
  dan bot TypeScript lockstep 0 mismatch di 72 jalur sintetis):
  1,068521 BTC (BTC akhir 1,088195, worst drawdown 1,808%, 3 trade).
  Practice sedikit di bawah build8 (1,071944) karena entri awal
  yang dimajukan masuk 4 step lebih awal di jalur practice;
  practice hanya diagnostik — skor yang membayar adalah replay
  sesudah entri tutup, dan di metrik itulah varian ini unggul.
- Uji upgrade: 55 kandidat di-screen di dua basis seed segar
  (n=100 per rezim per basis), finalis dan stack-nya dikonfirmasi
  di tiga gelombang di dua basis segar berikutnya (n=300), dan
  4 kandidat lolos bar diuji di dua basis final segar terakhir
  (n=300). Varian ini mengungguli build8 S5 di metrik turnamen
  berbobot rezim: selisih pooled +0,0129 (CI95 bootstrap
  berpasangan [+0,0073, +0,0179]) di putaran konfirmasi dan
  +0,0157 (CI95 [+0,0102, +0,0211]) di putaran final, dengan DD
  p90 +0,40–0,41 poin persentase di atas S5 (di bawah batas risiko
  +0,5 poin) dan selisih positif di ketiga pembobotan rezim
  alternatif (rata/tren/chop).
- Gain bersifat sinergis: entri lebih awal (13 close) sendiri
  netral, maks 1 entri sendiri +0,003, tetapi digabung keduanya
  +0,008, dan ditambah pita 0,965 serta guard 4,75% menjadi
  +0,013–0,016. Tuas lain yang diuji dan ditolak: guard sadar-Dmax
  ber-cap (DD p90 +0,7–1,5 poin, melewati batas risiko), keluar
  basi 120 step (−0,045), bank parsial 50% (−0,021), guard-ketat
  awal 3,5% (−0,007), bank 1,07/1,11 (−0,03/−0,07), entri 21
  close (−0,009), trail skala-vol dan konfirmasi exit ganda
  (netral s.d. negatif).
