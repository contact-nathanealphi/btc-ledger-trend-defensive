# BTC Ledger — Tren-Defensif ETH-Primer

![make.fun bounty](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)
![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/contact-nathanealphi/btc-ledger-trend-defensive/rank.svg)
![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/contact-nathanealphi/btc-ledger-trend-defensive/reward.svg)

Entri untuk bounty [BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) di [make.fun](https://make.fun).

Bot berdagang ETH melawan BTC pada candle 15 menit dengan aturan
tren-defensif: entri 20% hanya sesudah tren 4 jam terbukti melewati hurdle
volatilitas atau menembus tertinggi 32 step, pyramid maksimal 3 tranche,
trailing stop 2,5%, hard stop 3%,
guard drawdown portofolio 2,5%, kunci untung di ekuitas 1,035 BTC, dan
fallback eligibilitas di step 250. Skor kompetisi adalah BTC akhir dikali
(1 − worst drawdown), jadi bot ini mengutamakan drawdown dangkal di atas
profit besar yang bergejolak. Detail lengkap ada di [STRATEGY.md](STRATEGY.md).

## Menjalankan

`main.ts` adalah entrypoint (Node 22+, tanpa dependensi). Bot membaca satu
baris JSON candle per baris dari stdin dan menjawab satu baris keputusan
(`hold`, `buy` dengan `pct`, atau `sell` dengan `pct`) per candle.

Lisensi: MIT (lihat [LICENSE](LICENSE)).
