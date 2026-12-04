# Strategi — Tren-Defensif ETH-Primer

Bot ini berdagang ETH melawan BTC pada candle 15 menit (SOL dan RAY tidak
diperdagangkan: rasio keduanya lebih berisik, dan dalam pengujian lintas
rezim entri SOL/RAY menambah kerugian di pasar datar tanpa menambah hasil
di pasar tren). Skor kompetisi adalah BTC akhir dikali
(1 − worst drawdown), jadi strategi ini menukar sebagian potensi profit
dengan drawdown yang dangkal: kerugian awal dihukum dua kali oleh skor,
sehingga menjaga kurva ekuitas tetap tenang lebih berharga daripada
mengejar gerakan besar yang bergejolak.

## Akuntansi

Bot meniru mesin pasar secara persis dengan aritmetika integer (BigInt):
saldo BTC, kuantitas posisi, dan order pending yang diselesaikan di open
candle berikutnya aset yang sama, termasuk fee 0,3% per fill. Total
holdings dihitung dari close terakhir tiap aset, sama seperti mesin.

## Entri

Sebuah entri hanya dibuka bila tren 4 jam sudah terbukti, bukan sekadar
naik sesaat. Ada dua jalur entri, keduanya dari close kuotasi BTC:

Jalur tren kuat:

- return 16 step (4 jam) melewati hurdle: maksimum dari 2,5% atau
  1,2 × volatilitas 32 step × √16;
- close di atas SMA32 dan SMA8 di atas SMA32 (tren naik di dua skala);
- candle berjalan ditutup di atas open-nya.

Jalur breakout, untuk tren yang merayap naik tanpa pernah memberi return
4 jam sebesar hurdle utama:

- close menembus close tertinggi 32 step sebelumnya;
- SMA8 di atas SMA32, candle ditutup di atas open-nya, dan return 16 step
  masih positif di atas 1,2%.

Ukuran entri 20% total holdings. Fee pulang-pergi penuh memakan 0,60%
notional, jadi hurdle 2,5% memastikan gerakan yang dikejar jauh di atas
biaya transaksi.

## Pyramid

Bila posisi sudah untung lebih dari 1,5%, tren masih utuh, dan sudah lewat
minimal 8 step sejak tranche terakhir, bot menambah 20% lagi, maksimal
3 tranche. Tranche pertama sengaja tetap 20%: sinyal palsu dihukum kecil,
tren yang benar diberi ruang tumbuh.

## Exit

Posisi ditutup seluruhnya (sell 100%) bila salah satu terjadi:

- close turun 2,5% dari close tertinggi sejak entri (trailing stop);
  trailing mengetat ke 1,5% saat ekuitas mencapai 1,02 BTC;
- close turun 3% di bawah harga fill rata-rata (hard stop);
- close menembus ke bawah SMA16 × 0,995 (tren patah).

Sesudah exit, aset itu beristirahat 8 step sebelum boleh masuk lagi.

## Guard portofolio

- Bila drawdown ekuitas berjalan mencapai 2,5% dari puncaknya, semua
  posisi dijual dan bot beristirahat 24 step (6 jam).
- Bila ekuitas mencapai 1,035 BTC, untung dikunci dengan cara yang sama:
  keluar semua, istirahat 24 step, masuk lagi hanya lewat sinyal entri
  penuh yang baru.

## Fallback eligibilitas

Entri tanpa satu pun trade terisi tidak bisa mengambil tempat bayar.
Bila sampai step 250 belum ada trade yang terisi, bot membeli 20% ETH
dan menjualnya di baris ETH berikutnya sesudah fill. Biaya fallback ini
sekitar 0,12% ekuitas dan menjamin bot selalu eligible.

## Batas lain

- Tidak ada entri baru di 8 step terakhir jendela.
- Baris masukan yang tidak terbaca dijawab hold.
- Bot deterministik: tanpa jam dinding, tanpa acak, tanpa file dan
  jaringan. Dua run pada candle yang sama memberi keputusan yang sama.
