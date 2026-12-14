# Manara proof

Status at 14 Dec 2026. Deployed and proven on Atlantic Testnet. Three levels, kept separate on purpose: proven onchain, tested locally, waiting on the address pack.

## Proven onchain

- Atlantic Testnet RPC is live: chain ID 688689 (0xa8231), gas price about 10 gwei at check time. Read directly from https://atlantic.dplabs-internal.com
- ManaraPolicy: 0x32a29928128dc08b128fdA2FAdbf8c99546D8265, deploy tx https://atlantic.pharosscan.xyz/tx/0xc5908c15639b19f1bbf975f0a33912ef3e4649785ca1bc97e191ee27e52be8f3
- ManaraDrop: 0xE65C84ff308cc94fE27F0c9f5a95F37F1F1679D8, deploy tx https://atlantic.pharosscan.xyz/tx/0xafde353e67b2c99fcc9489880cb4785bdcb181b91e04106afc4e83718806fdcf
- Sponsor: 0x4315F7Db3043A63b832985E078E6fbBeb0D6D8A2 (our test wallet until the address pack arrives)
- Zero balance recipient claimed, sponsor paid gas, recipient received 0.001 PHRS: https://atlantic.pharosscan.xyz/tx/0xbcc4cc55c8db4db7c56fb7ef9cf2fb4027f7638de8e337f40bc208020aae08b3
- Second claim same wallet refused onchain. Not allowlisted wallet refused, reason 4.
- Second recipient claimed and filled the daily cap of 2: https://atlantic.pharosscan.xyz/tx/0xa2df2571fc75eb2e44ec48b72edd8721cd7d73285097186bbb48ca21564f8a0a
- Claim over the daily cap refused, reason 6.
- After the over cap proof, daily cap raised to 20 for judges: https://atlantic.pharosscan.xyz/tx/0x7b343dda7582adb137c590df02043fd6cc2a49954e16bd5d0ec909300ea4f6b2
- Verified fresh after proof: totalSponsored 2, drop balance 0.003 PHRS, sponsor balance about 0.00468 PHRS. Full machine readable record in PROOF.json and deployments.json.

## Tested locally

16 of 16 tests passing (`npm test`, Hardhat local chain):

1. Sponsor claims for a zero balance recipient, recipient receives, sponsor pays.
2. willPay answers before anyone pays, with reason codes.
3. Second claim same wallet refused, reason 5.
4. Claim over daily cap refused, reason 6, cap resets next UTC day.
5. Not allowlisted refused, reason 4.
6. Expired refused, reason 2.
7. Gas price above max refused onchain via the actual transaction gas price, reason 3.
8. Paused refused, reason 1.
9. Stranger cannot submit claimFor and burn the cap.
10. Nobody can record a claim directly in the policy to burn a wallet.
11. Two drops sharing one policy cannot bypass the cap or the one claim rule.
12. Reentrant claimer contract gets paid once only.
13. Empty drop refuses without burning the claim.
14. Sponsor swapped by config, old sponsor loses claimFor.
15. Owner withdraws leftover only after expiry.
16. Only owner changes config.

## How the test funds blocker was cleared

Test funds. Fresh test wallets were generated locally, keys in `.wallets.json` mode 600, gitignored, never printed. Public addresses:

- Deployer: 0x1F6ED08B955a8a611225407082E3E174C7B54e87
- Sponsor: 0x4315F7Db3043A63b832985E078E6fbBeb0D6D8A2
- Recipients and outsider are in config.json and .wallets.json.

Faucet routes checked 14 Dec 2026:

- Official faucet is now on Pharos Port, port.pharos.xyz/faucet: maximum 0.05 PHRS every 12 hours, but it needs a connected wallet, there is no address only claim button. Captcha was completed in the browser, no wallet connected, no claim made there.
- ZAN faucet needs login, Faroswap needs a follow, Stakely needs a public post. None used.
- Address only faucet, faucet.zalalena.com/pharos: claimed exactly once, 0.001 PHRS to the deployer, tx 0x83deee48e838c32c3557b93957464a732b19e9d63829ce97f3e203ca25e9d5ba, verified on Atlantic RPC, deployer balance 0.001 PHRS, sponsor still zero. Next claim there is after a 60 minute cooldown, maximum 10 per day.
- Official docs, docs.pharos.xyz: Get PROS Gas covers mainnet PROS only. No Atlantic faucet page in the docs index.

0.001 PHRS is not enough. Measured locally on 14 Dec 2026, deploy plus setup is about 1.71M gas, so about 0.017 PHRS at 10 gwei, plus 0.005 PHRS to fund the drop and 0.005 PHRS of gas money for the sponsor, who is the sender on every claim and every refused claim. Total needed is about 0.027 to 0.029 PHRS. The deploy script now checks this before deploying anything and tops up the sponsor gas itself, tested locally with 16 of 16 tests still passing. One official Port faucet claim of 0.05 PHRS, or a funded address pack, covers all of it with room to spare. The address only faucet at 0.001 PHRS per claim, 10 per day, does not get there in time on its own. Deploy and prove scripts are ready:

```bash
npm run deploy:atlantic
npm run prove:atlantic
```

The prove script runs claim succeeds, second claim refused, not allowlisted refused, cap fills, over cap refused, and verifies each step by reading chain state fresh. It writes PROOF.json with explorer links. Expired refusal onchain needs a short expiry policy or waiting past expiry, the local test already covers it.

## Waiting on the address pack

- Sponsor address from Pharos plugs in with `policy.setSponsor(address)`, no redeploy. Config note is in config.json.
- If the pack carries a native sponsored transaction path or an official willPay interface, adapt the policy to it and rerun the proof. No official willPay interface was found in public docs checked 14 Dec 2026, and Manara does not claim otherwise.
- The pack is still pending at proof time. Registration is done, pack not arrived yet, confirmed by Superfly 14 Dec 2026.

## Sources checked

- https://docs.pharos.xyz/llms.txt (docs index, no sponsored transactions or willPay page listed)
- https://docs.pharos.xyz/getting-started/network/atlantic-testnet.md (chain 688689, RPC, explorer)
- https://docs.pharos.xyz/getting-started/gas-model.md (EIP-1559 compatible, gas limit buffer advice)
- https://docs.pharos.xyz/getting-started/get-pros-gas.md (mainnet PROS only, no testnet faucet)
- https://docs.pharos.xyz/developer-guide/hardhat.md (Hardhat and ethers path)
