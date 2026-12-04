# BTC Ledger — ETH Ride Penuh Stack Bantalan

![make.fun bounty](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)
![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/contact-nathanealphi/btc-ledger-trend-defensive/rank.svg)
![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/contact-nathanealphi/btc-ledger-trend-defensive/reward.svg)

Entri untuk bounty [BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) di [make.fun](https://make.fun).

Bot berdagang ETH melawan BTC pada candle 15 menit. Turnamen membayar
3 tempat teratas, jadi bot mengejar ekor kanan: entri awal 100% sesudah
17 close hanya bila tren 4 jam tidak negatif, keluar hanya pada break
besar (trailing 6%/3,5% atau close di bawah SMA64 × 0,975), kunci bank
trailing di ekuitas 1,10, guard portofolio di drawdown 4,5% (6% sesudah
puncak ekuitas ≥ 1,03) atau ekuitas 1,09, entri awal ditunda selama
volatilitas 16 step di atas 0,5% di awal jendela, masuk lagi hanya pada
high 64 step baru (maks 2 entri, tanpa entri baru di 48 step terakhir), dan
fallback eligibilitas di step 250. Skor kompetisi adalah BTC akhir
dikali (1 − worst drawdown). Detail lengkap ada di [STRATEGY.md](STRATEGY.md).

## Menjalankan

`main.ts` adalah entrypoint (Node 22+, tanpa dependensi). Bot membaca satu
baris JSON candle per baris dari stdin dan menjawab satu baris keputusan
(`hold`, `buy` dengan `pct`, atau `sell` dengan `pct`) per candle.

Lisensi: MIT (lihat [LICENSE](LICENSE)).
