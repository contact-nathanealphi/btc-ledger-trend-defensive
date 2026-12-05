# Strategy — Basket 50/30/20 + Basket Kedua + Rem Crash Kecepatan (build18)

## Ringkasan

Bot ini adalah S12 (build16) ditambah satu mekanisme baru:
rem crash kecepatan. Kaki pertama dan basket kedua tidak
berubah. Yang baru di build18 (promosi kandidat W03 dari
tourney build18) adalah rem yang melikuidasi portofolio segera
saat collapse serentak terdeteksi, sebelum guard level
tersentuh, lalu mengizinkan re-entry cepat sesudahnya.

Alasan strukturalnya: skor `BTC akhir x (1 - worst drawdown)`
dibayar pada replay pasca-tutup. Kelemahan terukur S12 adalah
crash cepat di tengah jendela: basket penuh menghantam crash
sampai guard exit, drawdown terkunci sekitar 6,5% di rezim
crash-recovery, dan basket kedua yang masuk belakangan tidak
bisa menebus faktor (1 - D) yang sudah rusak — peluang podium
rezim itu hanya sekitar 4%. Rem kecepatan memotong collapse
pada drawdown sekitar 2-3% (sebelum guard 4,75%), menjaga
anggaran drawdown, lalu re-entry cepat menangkap kaki
pemulihan. Di rezim tren rem nyaris tidak pernah terpicu:
drift positif membuat return-8 ketiga aset <= -2% serentak
hampir mustahil, jadi kaki tren awal yang membayar podium
tidak tersentuh. Yang dipotong hanya collapse, bukan pullback
biasa dan bukan kaki tren.

## Aturan kaki pertama (identik S11/S12)

1. **Entri basket per aset** sesudah 3 close aset itu, hanya bila
   return 2 step terakhir >= -1%; gerbang yang gagal menunda
   entri aset itu ke step berikutnya (bukan membatalkannya), dan
   bila sudah ada 17 close dengan volatilitas 16 step (simpangan
   baku populasi return log) > 0,5% di awal jendela (s.d. step
   64), entri ditunda sampai pasar tenang. Ukuran beli = bobot
   aset (ETH 50, SOL 30, RAY 20), dibatasi kas yang tersedia.
2. **Tanpa tambah posisi dan tanpa entri ulang pada kaki
   pertama**: satu basket penuh yang bersih.
3. **Exit lewat likuidasi portofolio**: kunci bank trailing
   (ekuitas pernah >= 1,10 lalu turun 4% dari puncak -> keluar
   semua, jeda 64 step) atau guard bertahap (ambang drawdown
   naik linear dari 4,75% di puncak ekuitas 1,00 ke 7,0% di
   puncak >= 1,06; drawdown melewati ambang atau ekuitas >= 1,09
   -> keluar semua, jeda 48 step). Saat likuidasi tiap aset
   dijual 100% pada barisnya; sisa debu akibat pembulatan floor
   mesin dijual ulang sampai posisi nol.
4. **Tanpa entri baru pada 48 step terakhir** (step >= 240).

## Rem crash kecepatan (baru di build18)

5. **Pemicu rem** (hanya kaki pertama, maksimum satu kali,
   aktif mulai step 8, hanya saat ada posisi): bila return
   8 step ketiga aset semuanya <= -2% pada step yang sama,
   portofolio dilikuidasi segera (jeda 8 step), mendahului
   guard level. Pemeriksaan rem dilakukan sebelum kunci dan
   guard pada step itu.
6. **Re-entry sesudah exit rem**: sesudah likuidasi rem selesai
   dan bot duduk di kas, re-entry boleh masuk bila trigger
   cepat terpenuhi (return 8 step >= +0,75% pada ketiga aset
   dan close di atas SMA8) ATAU trigger ketat basket kedua
   terpenuhi (return 32 step > +2% dan close di atas SMA32
   pada ketiga aset), mana yang lebih dulu. Arming paling cepat
   4 step sesudah likuidasi selesai, paling lambat step 224,
   dan hanya bila ekuitas saat exit rem <= 1,05. Kaki re-entry
   identik kaki basket kedua: bobot 50/30/20 tanpa gerbang per
   aset, guard bertahap relatif terhadap ekuitas awal kaki,
   kunci trailing relatif 1,10x/4%, stop keras 2,5% di bawah
   ekuitas awal kaki, tanpa target bank. Maksimum satu
   re-entry per run (rem dan basket kedua berbagi kuota ini).

## Aturan basket kedua (identik S12)

7. **Arming**: sesudah likuidasi kaki pertama selesai lewat
   guard, kunci, atau bank (bukan rem) dan bot duduk di kas,
   basket kedua boleh masuk bila ketiga aset menunjukkan tren
   pulih: return 32 step > +2% dan close di atas SMA32.
   Arming paling cepat 16 step sesudah likuidasi selesai,
   paling lambat step 160, dan hanya bila ekuitas saat exit
   <= 1,05. Maksimum satu re-entry per run.
8. **Entri dan guard kaki kedua** sama seperti kaki re-entry
   rem pada aturan 6.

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

## Validasi (build18)

Kandidat diuji melawan S12 dengan pra-registrasi tertulis
sebelum screen (basis segar non-overlap antar tahap): screen
dua gelombang (basis 1551000+1571000, 35 kandidat satu
keluarga rem), confirm (1591000+1611000, n=300/rezim/basis),
final segar (1631000+1651000). Hasil kandidat ini: confirm
delta tourney +0,0105 (CI95 berpasangan [+0,0075, +0,0138],
DD p90 maks -0,16pp), final segar +0,0097 (CI95 [+0,0062,
+0,0136], DD maks -0,17pp) — lolos bar promosi pra-registrasi
(confirm delta >= +0,005, CI95 > 0, DD <= +0,5pp; final
delta > 0, CI95 > 0, DD <= +0,5pp); seleksi di antara delapan
pelolos final adalah confirm pooled tertinggi. Bar delta
+0,02 tidak tercapai. Mekanisme delta terukur di final segar:
rezim crash-recovery peluang podium 0,023-0,030 -> 0,213-0,250
dengan DD median 6,66 -> 5,84; rezim tren (blowoff, iid_up,
ar_up, grind_up, bootstrap) tidak berubah berarti. Practice
tidak berubah dari S12 (1,060401; rem tidak terpicu pada jalur
practice). Port TypeScript diverifikasi lockstep terhadap
replika Python: practice identik sampai pBTC, 0 mismatch pada
24 jalur sintetis, 40 jalur stress, dan 32 jalur fokus-rem
(9 di antaranya benar-benar memicu rem), uji gap dan edge
cocok.
