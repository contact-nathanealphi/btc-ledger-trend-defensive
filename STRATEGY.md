# Strategy — Basket 50/30/20 Exit Portofolio (build13)

## Ringkasan

Bot membagi modal ke tiga aset sejak entri sangat awal — ETH 50%,
SOL 30%, RAY 20% — lalu menahan basket itu utuh sampai guard
portofolio memicu likuidasi total. Pendahulu S10 menaruh 100% di
ETH; build13 menguji keluarga alokasi yang berbeda: skor
`BTC akhir x (1 - worst drawdown)` membayar drawdown terburuk
portofolio, jadi membagi posisi ke tiga aset yang tidak bergerak
persis bersama menurunkan suku drawdown pada hampir semua jalur
tanpa biaya fee tambahan (turnover total tetap 100% masuk dan
100% keluar). Exit diputuskan hanya di level portofolio: screen
build13 menunjukkan exit per aset (trailing/SMA64 per aset)
memotong kaki tren yang sedang berjalan di aset lain, sedangkan
basket yang ditahan utuh sampai guard bekerja menangkap kaki
tren lambat (grind) dan tren autoregresif jauh lebih sering.
Entri per aset meniru entri S10 (sesudah 3 close, return 2 step
>= -1%, gagal berarti tunda dan coba lagi, plus tunda-vol awal),
sehingga satu-satunya perubahan struktural terhadap S10 adalah
alokasi basket dan exit portofolio.

## Aturan

1. **Entri basket per aset** sesudah 3 close aset itu, hanya bila
   return 2 step terakhir >= -1%; gerbang yang gagal menunda
   entri aset itu ke step berikutnya (bukan membatalkannya),
   dan bila sudah ada 17 close dengan volatilitas 16 step
   (simpangan baku populasi return log) > 0,5% di awal jendela
   (s.d. step 64), entri ditunda sampai pasar tenang. Ukuran
   beli: ETH 50%, SOL 30%, RAY 20% dari ekuitas, dibatasi kas
   yang tersedia saat baris aset itu tiba. Entri sangat awal
   dipertahankan dari S10 karena ambang podium rezim tren
   menuntut BTC akhir tinggi sesudah suku drawdown; kas
   menganggur di awal jendela memangkas peluang ekor kanan.
2. **Tanpa tambah posisi dan tanpa entri ulang**: tiap aset
   dibeli paling banyak sekali. Aset yang sudah keluar tidak
   dibeli lagi — masuk ulang membayar fee dua kali dan menambah
   drawdown tanpa menambah peluang podium yang berarti di uji
   rezim (realokasi hasil exit ke aset yang masih memegang juga
   teruji lebih lemah daripada basket utuh).
3. **Keluar hanya lewat likuidasi portofolio**, dua pemicu:
   kunci bank trailing (ekuitas pernah >= 1,10 lalu turun 4%
   dari puncaknya -> keluar semua, jeda 64 step) dan guard
   bertahap (ambang drawdown naik linear dari 4,75% di puncak
   ekuitas 1,00 ke 7,0% di puncak >= 1,06; drawdown melewati
   ambang itu atau ekuitas >= 1,09 -> keluar semua, jeda
   48 step). Saat likuidasi tiap aset dijual 100% pada barisnya
   sendiri; sisa debu posisi akibat pembulatan floor mesin
   dijual ulang pada baris berikutnya sampai posisi nol.
   Tidak ada trailing stop atau pita SMA per aset: di basket,
   pullback satu aset di dalam tren portofolio adalah derau
   yang terdiversifikasi, bukan sinyal keluar.
4. **Tidak ada entri baru pada 48 step terakhir**: sisa waktu
   di ekor jendela tidak cukup untuk mencapai ambang podium,
   dan entri telat hanya menambah drawdown.
5. **Fallback eligibilitas**: belum ada trade terisi s.d.
   step 250 -> beli 20% ETH, jual di baris ETH berikutnya
   sesudah fill. Tanpa satu trade terisi bot tidak bisa
   mengambil tempat bayar.

## Akuntansi & determinisme

Akuntansi bot-side meniru mesin ledger persis dengan integer
BigInt untuk ketiga aset: spend = floor(ekuitas x pct / 100)
dengan ekuitas = kas + nilai semua posisi pada close terakhir,
fee 0,3% per fill di open candle berikutnya, order pending per
aset diselesaikan di baris berikutnya aset yang sama, dan order
gugur bila aset hilang di step berikutnya (no_candle). Jumlah
jual meniru rumus mesin `floor(ekuitas x 10^12 / close
terakhir)` dibatasi posisi, sehingga debu sisa akibat
pembulatan sama persis dengan mesin dan dibersihkan dengan
penjualan ulang. Bot deterministik: tanpa jam dinding, tanpa
acak, tanpa network/file; baris rusak dijawab hold. Dua
eksekusi memberi keputusan identik di tiap baris.

## Validasi build13

- Skor practice (mesin eksak, bot TypeScript lockstep identik
  simulasi Python: 0 mismatch di 72 jalur sintetis, termasuk
  uji gap candle per aset dan gap tepat di step entri):
  1,060401 BTC (BTC akhir 1,080033, worst drawdown 1,818%,
  6 trade). Practice hanya diagnostik — skor yang membayar
  adalah replay sesudah entri tutup, dan di metrik itulah
  varian ini unggul; practice S10 (1,070988) lebih tinggi
  karena jendela practice dipimpin kaki ETH, yang justru
  diencerkan basket.
- Uji upgrade melawan S10: 36 kandidat keluarga basket
  di-screen di dua basis seed segar (n=100 per rezim per
  basis), 8 finalis dikonfirmasi di dua basis segar berikutnya
  (n=300), dan 7 kandidat lolos bar diuji di dua basis final
  segar terakhir (n=300). Varian ini mengungguli S10 di metrik
  turnamen berbobot rezim: selisih pooled +0,0327 (CI95
  bootstrap berpasangan [+0,0253, +0,0402]) di putaran
  konfirmasi dan +0,0302 (CI95 [+0,0222, +0,0377]) di putaran
  final segar — menembus bar +0,02 di kedua putaran — dengan
  DD p90 justru 0,04–0,05 poin persentase di bawah S10 dan
  selisih positif di ketiga pembobotan rezim alternatif
  (rata/tren/chop). Empat basis segar independen semua positif
  (+0,028 s.d. +0,034).
- Sumber gain per rezim (final): tren autoregresif +0,14–0,16
  peluang podium, grind naik +0,15–0,18, tren iid +0,03–0,04,
  blowoff +0,01–0,04, dengan drawdown median lebih rendah di
  hampir semua rezim. Biaya yang dibayar jujur: rezim bootstrap
  dari jendela practice -0,08 s.d. -0,11 (kaki ETH practice
  terencerkan basket) dan crash-recovery tetap ~0 seperti S10.
  Tuas lain yang diuji dan ditolak: basket sama-rata 33/33/33
  dengan exit per aset (-0,025), gerbang entri permanen tanpa
  retry (-0,015 s.d. -0,025), gerbang r2 >= 0 (-0,158),
  trailing ketat per aset (-0,081), guard longgar 5,5% di atas
  exit portofolio (DD +0,53 poin, gugur bar risiko), realokasi
  hasil exit (+0,011 s.d. +0,019 — positif tetapi di bawah
  basket utuh), entri 5 close (-0,036).
