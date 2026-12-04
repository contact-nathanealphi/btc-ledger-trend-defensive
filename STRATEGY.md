# Strategi — Tren-Defensif ETH-Primer

Bot ini berdagang ETH dan SOL melawan BTC pada candle 15 menit (RAY tidak
diperdagangkan: volatilitas rasionya paling tinggi dan sinyalnya paling
berisik di antara tiga aset). Skor kompetisi adalah BTC akhir dikali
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

Sebuah aset hanya dibeli bila tren 4 jamnya sudah terbukti, bukan sekadar
naik sesaat. Syaratnya, dari close kuotasi BTC aset itu:

- return 16 step (4 jam) melewati hurdle: maksimum dari 2,5% atau
  1,2 × volatilitas 32 step × √16; hurdle SOL dikali 1,3 karena rasionya
  lebih berisik daripada ETH;
- close di atas SMA32 dan SMA8 di atas SMA32 (tren naik di dua skala);
- candle berjalan ditutup di atas open-nya.

Ukuran entri 20% total holdings. Fee pulang-pergi penuh memakan 0,60%
notional, jadi hurdle 2,5% memastikan gerakan yang dikejar jauh di atas
biaya transaksi.

## Pyramid

Bila posisi sudah untung lebih dari 2%, tren masih utuh, dan sudah lewat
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
