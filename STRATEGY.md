# Strategy — Basket 50/30/20 + Basket Kedua Sesudah Exit (build16)

## Ringkasan

Kaki pertama bot ini identik S11 (build13): modal dibagi sejak
entri sangat awal ke tiga aset — ETH 50%, SOL 30%, RAY 20% — dan
basket ditahan utuh sampai guard portofolio memicu likuidasi
total. Yang baru di build16 (promosi kandidat Y01 dari build15)
adalah satu basket kedua sesudah likuidasi kaki pertama selesai.

Alasan strukturalnya: skor `BTC akhir x (1 - worst drawdown)`
dibayar pada replay pasca-tutup. Kelemahan terukur S11 adalah
jalur crash-then-recover: crash di tengah jendela memicu guard
exit di sekitar ekuitas 0,90-0,97, lalu kaki pemulihan +10%
terlewat karena bot tidak pernah masuk lagi, sehingga jalur itu
nyaris tidak pernah mencapai zona podium. Pada jalur yang sudah
keluar lewat guard, skor S11 sudah jauh di bawah ambang podium,
jadi basket kedua yang gagal hanya memperdalam drawdown pada
jalur yang memang sudah kalah, sedangkan basket kedua yang
berhasil bisa mengangkat jalur ke zona podium. Basket kedua
hanya diizinkan bila ekuitas saat exit <= 1,05, sehingga jalur
yang sudah bank di zona podium tidak pernah dipertaruhkan ulang.

## Aturan kaki pertama (identik S11)

1. **Entri basket per aset** sesudah 3 close aset itu, hanya bila
   return 2 step terakhir >= -1%; gerbang yang gagal menunda
   entri aset itu ke step berikutnya (bukan membatalkannya), dan
   bila sudah ada 17 close dengan volatilitas 16 step (simpangan
   baku populasi return log) > 0,5% di awal jendela (s.d. step
   64), entri ditunda sampai pasar tenang. Ukuran beli = bobot
   aset (ETH 50, SOL 30, RAY 20), dibatasi kas yang tersedia.
2. **Tanpa tambah posisi dan tanpa entri ulang pada kaki
   pertama**: satu basket penuh yang bersih.
3. **Exit hanya lewat likuidasi portofolio**: kunci bank trailing
   (ekuitas pernah >= 1,10 lalu turun 4% dari puncak -> keluar
   semua, jeda 64 step) atau guard bertahap (ambang drawdown
   naik linear dari 4,75% di puncak ekuitas 1,00 ke 7,0% di
   puncak >= 1,06; drawdown melewati ambang atau ekuitas >= 1,09
   -> keluar semua, jeda 48 step). Saat likuidasi tiap aset
   dijual 100% pada barisnya; sisa debu akibat pembulatan floor
   mesin dijual ulang sampai posisi nol.
4. **Tanpa entri baru pada 48 step terakhir** (step >= 240).

## Aturan basket kedua (baru di build16)

5. **Arming**: sesudah likuidasi kaki pertama selesai (semua
   posisi nol) dan bot duduk di kas, basket kedua boleh masuk
   bila pada step itu ketiga aset menunjukkan tren pulih:
   return 32 step > +2% dan close di atas SMA32. Arming paling
   cepat 16 step sesudah likuidasi selesai, paling lambat step
   160, dan hanya bila ekuitas saat exit <= 1,05. Maksimum satu
   re-entry per run.
6. **Entri basket kedua** memakai bobot yang sama (ETH 50, SOL
   30, RAY 20) tanpa gerbang per aset dan tanpa tunda-vol;
   ukuran beli dibatasi kas tersedia, minimum 20%.
7. **Guard kaki kedua relatif terhadap ekuitas awal kaki**:
   puncak kaki di-reset ke ekuitas re-entry; guard bertahap
   4,75%->7,0% dihitung dari puncak kaki (kenaikan penuh pada
   puncak kaki +6% dari awal kaki); kunci trailing relatif
   (puncak kaki >= 1,10x awal kaki lalu turun 4% -> keluar,
   jeda 64); stop keras bila ekuitas turun 2,5% di bawah
   ekuitas awal kaki. Tanpa target bank pada kaki kedua: kaki
   menunggang sampai guard, stop, kunci, atau akhir jendela
   (tanpa entri baru pada 48 step terakhir tetap berlaku).

## Fallback eligibilitas

Tanpa trade terisi s.d. step 250 -> beli 20% ETH lalu jual pada
baris ETH berikutnya (tanpa trade bot tidak bisa mengambil
tempat bayar).

## Akuntansi

Bot meniru mesin ledger persis dengan integer BigInt: order
pending diselesaikan di open baris berikutnya aset yang sama;
order yang asetnya hilang di step berikutnya gugur (no_candle).
Jumlah jual sell 100% dihitung seperti mesin
(floor(ekuitas x 10^12 / close terakhir), dibatasi posisi) agar
debu sisa identik dengan replika Python yang dipakai untuk
screening.

## Validasi (build15-16)

Kandidat diuji melawan S11 dengan pra-registrasi tertulis
sebelum screen (basis segar non-overlap antar gelombang):
screen (basis 1311000+1331000), confirm (1351000+1371000,
n=300/rezim/basis), final segar (1391000+1411000). Hasil
kandidat ini: confirm delta tourney +0,0069 (CI95 berpasangan
[+0,0047, +0,0094], DD p90 maks +0,42pp), final segar +0,0054
(CI95 [+0,0035, +0,0073], DD maks +0,40pp) — lolos bar promosi
pra-registrasi (confirm delta >= +0,005, CI95 > 0, DD <=
+0,5pp; final delta > 0, CI95 > 0, DD <= +0,5pp). Practice
tidak berubah dari S11 (1,060401; basket kedua tidak terpicu
pada jalur practice karena exit terjadi sesudah step 160).
Port TypeScript diverifikasi lockstep terhadap replika Python:
practice identik sampai pBTC, 0 mismatch pada 24 jalur sintetis
dan 40 jalur stress (9 di antaranya benar-benar memakai basket
kedua), uji gap dan edge cocok.
