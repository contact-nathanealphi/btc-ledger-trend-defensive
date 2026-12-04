# BTC Ledger — ETH Ride Awal Terfilter Tren

![make.fun bounty](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)
![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/contact-nathanealphi/btc-ledger-trend-defensive/rank.svg)
![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/contact-nathanealphi/btc-ledger-trend-defensive/reward.svg)

Entri untuk bounty [BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) di [make.fun](https://make.fun).

Bot berdagang ETH melawan BTC pada candle 15 menit. Turnamen membayar
3 tempat teratas, jadi bot mengejar ekor kanan: entri awal 60% sesudah
17 close hanya bila tren 4 jam tidak negatif, tambah 30% sekali sesudah
tren terbukti, keluar hanya pada break besar (trailing 6%/3,5% atau
close di bawah SMA64 × 0,985), kunci bank trailing di ekuitas 1,07,
guard portofolio di drawdown 4% atau ekuitas 1,09, masuk lagi hanya
pada high 64 step baru (maks 3 entri), dan fallback eligibilitas di
step 250. Skor kompetisi adalah BTC akhir dikali (1 − worst drawdown).
Detail lengkap ada di [STRATEGY.md](STRATEGY.md).

## Menjalankan

`main.ts` adalah entrypoint (Node 22+, tanpa dependensi). Bot membaca satu
baris JSON candle per baris dari stdin dan menjawab satu baris keputusan
(`hold`, `buy` dengan `pct`, atau `sell` dengan `pct`) per candle.

Lisensi: MIT (lihat [LICENSE](LICENSE)).
