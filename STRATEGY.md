# Strategy — Basket 50/30/20 + Basket Kedua + Rem Crash Kecepatan + Rotasi Deviasi Mean-Reversion (build22)

## Ringkasan

Bot ini adalah S13 (build18) ditambah satu mekanisme baru:
rotasi deviasi mean-reversion antar-aset di tengah kaki
pertama. Entri basket pertama, rem crash kecepatan, basket
kedua, dan guard portofolio tidak berubah. Yang baru di
build22 (promosi kandidat W02 dari tourney build22) adalah
pertukaran posisi antar-aset berdasar deviasi tiap aset
terhadap rata-rata bergeraknya sendiri.

Alasan strukturalnya: skor `BTC akhir x (1 - worst drawdown)`
dibayar pada replay pasca-tutup. S13 memegang bobot statis
50/30/20 sepanjang kaki, sehingga deviasi antar-aset di
tengah kaki bekerja melawan nilai akhir dan drawdown.
Pengukuran build20/21 menunjukkan dispersi antar-aset
didominasi deviasi OU yang berbalik ke jalur tren, bukan
persistensi tren: rotasi momentum (jual terlemah, beli
pemimpin) kehilangan peluang podium karena menjual dasar
pullback dan membeli puncak deviasi. Rotasi deviasi membalik
tandanya dengan pemicu detrended: aset yang paling
overextended terhadap SMA32-nya sendiri dijual, hasilnya
dibelikan ke aset paling oversold, sehingga reversi deviasi
yang terukur (~85% dalam 32 step pada struktur OU) bekerja
untuk portofolio. Eksposur total tetap sekitar 100%; ini
bukan likuidasi dan bukan penjualan ke kas menunggu trigger.
Di rezim tren persisten deviasi pemimpin sebagian adalah
tren, sehingga rotasi membayar sebagian momentum — kerugian
itu terukur dan diterima karena keuntungan di rezim deviasi
(chop, grind_up) lebih besar pada bobot suite.

## Aturan kaki pertama (identik S11/S12/S13)

1. **Entri basket per aset** sesudah 3 close aset itu, hanya
   bila return 2 step terakhir >= -1%; gerbang yang gagal
   menunda entri aset itu ke step berikutnya (bukan
   membatalkannya), dan bila sudah ada 17 close dengan
   volatilitas 16 step (simpangan baku populasi return log)
   > 0,5% di awal jendela (s.d. step 64), entri ditunda
   sampai pasar tenang. Ukuran beli = bobot aset (ETH 50,
   SOL 30, RAY 20), dibatasi kas yang tersedia.
2. **Tanpa tambah posisi dan tanpa entri ulang pada kaki
   pertama** di luar rotasi deviasi di bawah: satu basket
   penuh yang bersih.
3. **Exit lewat likuidasi portofolio**: kunci bank trailing
   (ekuitas pernah >= 1,10 lalu turun 4% dari puncak ->
   keluar semua, jeda 64 step) atau guard bertahap (ambang
   drawdown naik linear dari 4,75% di puncak ekuitas 1,00 ke
   7,0% di puncak >= 1,06; drawdown melewati ambang atau
   ekuitas >= 1,09 -> keluar semua, jeda 48 step). Saat
   likuidasi tiap aset dijual 100% pada barisnya; sisa debu
   akibat pembulatan floor mesin dijual ulang sampai posisi
   nol.
4. **Tanpa entri baru pada 48 step terakhir** (step >= 240).

## Rem crash kecepatan (identik S13, build18)

5. **Pemicu rem** (hanya kaki pertama, maksimum satu kali,
   aktif mulai step 8, hanya saat ada posisi): bila return
   8 step ketiga aset semuanya <= -2% pada step yang sama,
   portofolio dilikuidasi segera (jeda 8 step), mendahului
   guard level.
6. **Re-entry sesudah exit rem**: trigger cepat (return
   8 step >= +0,75% pada ketiga aset dan close di atas SMA8)
   ATAU trigger ketat basket kedua (return 32 step > +2% dan
   close di atas SMA32 pada ketiga aset), mana lebih dulu;
   arming 4-224 step sesudah likuidasi selesai, hanya bila
   ekuitas exit <= 1,05; kaki re-entry = guard relatif +
   stop keras 2,5%, tanpa bank. Maksimum satu re-entry.

## Rotasi deviasi mean-reversion (baru di build22)

7. **Evaluasi** sekali per step pada panggilan aset pertama
   step itu (deviasi aset lain memakai close step
   sebelumnya — semantik sekuensial bot yang membaca baris
   satu per satu), hanya pada kaki pertama, step 40-240,
   maksimum 6 rotasi per run dengan cooldown 12 step
   antar-rotasi.
8. **Pemicu**: deviasi tiap aset = close terakhir / SMA32
   aset itu - 1. Bila aset yang dipegang dengan deviasi
   tertinggi >= +0,5% dan aset dengan deviasi terendah
   (dari pool beli: aset selain pemimpin yang sudah pernah
   masuk kaki ini, termasuk yang qty-nya 0 karena rotasi
   sebelumnya) <= -0,5% dan spread deviasi keduanya
   >= 2,5%, aset pemimpin deviasi dijual seluruhnya.
9. **Gerbang penjaga**: rotasi hanya bila mean return-8 aset
   yang dipegang > -1,5% (tidak membeli oversold di tengah
   collapse faktor; rem tetap backstop likuidasi) dan
   drawdown berjalan dari puncak kaki < 2,5% (konsentrasi ke
   aset terlemah tidak mendorong portofolio menembus guard).
10. **Kaki beli**: sesudah fill jual tercatat pada baris aset
    terjual sendiri (bot mengetahui fill pada baris aset
    itu), hasil penjualan dibelikan ke aset terlemah deviasi
    (cap 100% ekuitas, order minimum 20%), paling lambat
    8 step sesudah pencatatan fill; bila jendela lewat atau
    kas hasil penjualan < 20% ekuitas, rotasi ditutup dan
    kas tetap kas. Bila likuidasi portofolio aktif, rotasi
    yang berjalan dibatalkan. Order rotasi yang gugur karena
    candle aset hilang (no_candle) diterbitkan ulang pada
    baris berikut aset itu.

## Aturan basket kedua (identik S12/S13)

11. **Arming**: sesudah likuidasi kaki pertama selesai lewat
    guard, kunci, atau bank (bukan rem) dan bot duduk di
    kas, basket kedua boleh masuk bila ketiga aset
    menunjukkan tren pulih: return 32 step > +2% dan close
    di atas SMA32. Arming paling cepat 16 step sesudah
    likuidasi selesai, paling lambat step 160, dan hanya
    bila ekuitas saat exit <= 1,05. Maksimum satu re-entry
    per run. Rotasi deviasi tidak aktif pada kaki kedua.
12. **Entri dan guard kaki kedua** sama seperti kaki
    re-entry rem pada aturan 6.

## Fallback eligibilitas

Tanpa trade terisi s.d. step 250 -> beli 20% ETH lalu jual
pada baris ETH berikutnya (tanpa trade bot tidak bisa
mengambil tempat bayar).

## Akuntansi

Bot meniru mesin ledger persis dengan integer BigInt: order
pending diselesaikan di open baris berikutnya aset yang sama;
order yang asetnya hilang di step berikutnya gugur
(no_candle). Jumlah jual sell 100% dihitung seperti mesin
(floor(ekuitas x 10^12 / close terakhir), dibatasi posisi)
agar debu sisa identik dengan replika Python yang dipakai
untuk screening.

## Validasi (build22)

Kandidat diuji melawan S13 dengan pra-registrasi tertulis
sebelum screen (basis segar non-overlap antar tahap dan
terhadap build21): screen dua gelombang (basis
2031000+2051000, 24 + 14 kandidat satu keluarga rotasi
deviasi), confirm (2071000+2091000, n=300/rezim/basis),
final segar (2111000+2131000). Hasil kandidat ini: confirm
pooled 0,3927, delta +0,0216 (CI95 berpasangan [+0,0132,
+0,0298], DD p90 maks +0,37pp), final segar pooled 0,3837,
delta +0,0208 (CI95 [+0,0126, +0,0287], DD maks +0,39pp) —
lolos semua bar promosi pra-registrasi (confirm delta
>= +0,005, CI95 > 0, DD <= +0,5pp; final delta > 0, CI95
> 0, DD <= +0,5pp; bar data-nyata ketat: delta peluang
podium bootstrap -0,025 dan bootstrap0 -0,012, keduanya
>= -0,03; guardrail per-rezim berbobot >= 0,07: kerugian
terbesar iid_flat -0,043, dalam batas 0,05); seleksi di
antara pelolos final adalah confirm pooled tertinggi, dan
bar delta +0,02 tercapai pada confirm maupun final.
Mekanisme delta terukur di final segar: chop peluang podium
0,000 -> 0,175 dan grind_up 0,544 -> 0,704; biaya di rezim
tren persisten ar_up 0,720 -> 0,530 dan iid_up 0,594 ->
0,509 (bobot masing-masing 0,05); regime +0,011, crash_rec
tidak berubah (gerbang pasar + rem bekerja). Practice tidak
berubah dari S13 (1,060401; rotasi tidak terpicu pada jalur
practice). Port TypeScript diverifikasi lockstep terhadap
replika Python: practice identik sampai pBTC dan
deterministik dua run, 0 mismatch pada 24 jalur sintetis
dan 60 jalur stress (53 di antaranya benar-benar memicu
rotasi/re-entry), uji gap dan edge cocok.
