# Manara submission proof

Track 1: Custom willPay Policy Contract. Pharos Atlantic testnet, chain ID 688689.

## Manara

- Contract: [0x11F43E926806848315DB55a1d10F3602bc1806dc](https://atlantic.pharosscan.xyz/address/0x11F43E926806848315DB55a1d10F3602bc1806dc#code), source verified
- Deploy transaction: [0x84ab72d244db5290737968146bbe7067c252f62ad84865a196307df560ea15fb](https://atlantic.pharosscan.xyz/tx/0x84ab72d244db5290737968146bbe7067c252f62ad84865a196307df560ea15fb)
- Limits: 20 sponsored transactions per wallet, 0.005 PROS budget per wallet, 10 gwei gas price cap, 200000 gas limit cap
- Quota is stored per sender, so sponsored transactions from different wallets do not serialise
- `explain(ctx)` returns the reason before sending, so a decline never costs a nonce
- Track 1 funding approved after source and deployed bytecode review. 205 PROS locked in SponsorRegistry for Manara: [0xfead3a3e700628ca0a7453276c05fff4fdaf07a1907ba9ba65a2ebc1387b15f8](https://atlantic.pharosscan.xyz/tx/0xfead3a3e700628ca0a7453276c05fff4fdaf07a1907ba9ba65a2ebc1387b15f8)
- Registry gas cap set to 10 gwei: [0x87bb4677993a733d6e0a233b81724535120179300532ba49043d648e830bb2b9](https://atlantic.pharosscan.xyz/tx/0x87bb4677993a733d6e0a233b81724535120179300532ba49043d648e830bb2b9)

## Sponsored through Manara itself

Account B sent a sponsored transaction naming Manara as payer, calling the reference app. Status success, sender balance unchanged, Manara paid the gas and charged B one count and 0.0015 PROS of budget:
[0xbb769721c7169460c49639c664cdffd3e931da3ccf1256b4d08c33e2373874e0](https://atlantic.pharosscan.xyz/tx/0xbb769721c7169460c49639c664cdffd3e931da3ccf1256b4d08c33e2373874e0)

## Account B control

Account B: `0xb33958B443096AC7059e19A02C2fE4740dD44F95`

Successful sponsored transaction, payer ChallengeSponsor, sender paid no gas:
[0xecc5ca4692dd0030b5ddd05a3555e88f5424bc3013e90a062d551d6349093fa8](https://atlantic.pharosscan.xyz/tx/0xecc5ca4692dd0030b5ddd05a3555e88f5424bc3013e90a062d551d6349093fa8)

## Boundaries

1. Zero quota rejection. Account C, same call that succeeds for B, declined and charged to sender:
[0xd14e49b8f07a7965d74d36a4e9d8310f24023bf36c433191819f77b3a9b5afce](https://atlantic.pharosscan.xyz/tx/0xd14e49b8f07a7965d74d36a4e9d8310f24023bf36c433191819f77b3a9b5afce)

2. Tampered call isolation. Account A tamper attempt declined, budget intact:
[0xbfea0969efb7bd567e58e182718cac5afa713780d96152ab3c46185ab6a99bdf](https://atlantic.pharosscan.xyz/tx/0xbfea0969efb7bd567e58e182718cac5afa713780d96152ab3c46185ab6a99bdf)

3. Approved then target reverts. Quota still spent, payer still pays, receipt keeps the sponsor log:
[0x513e221429c8856cb937cc8236a7734943e11db57bf91b411e09b52094d77160](https://atlantic.pharosscan.xyz/tx/0x513e221429c8856cb937cc8236a7734943e11db57bf91b411e09b52094d77160)

## Tests

25 tests passing: willPay approval and quota charge, sender mismatch, count limit, budget limit, gas price and gas limit caps, target allowlist, pause, per sender isolation, owner only config, plus the earlier claim drop suite.

## Reproduce the check

```bash
npm ci
npx hardhat test
node sdk/cli.js check 0x11F43E926806848315DB55a1d10F3602bc1806dc <sender> <target>
```
