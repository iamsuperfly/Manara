# Manara

<img src="site/logo.svg" alt="Manara logo" width="96">

**Claim with zero balance. The sponsor pays the gas, the policy sets the limits.**

Manara is a sponsor pays drop for Pharos Atlantic Testnet. A recipient claims with a zero balance. The sponsor submits the claim and pays the gas. An onchain policy decides when the sponsor will pay, and refuses beyond the limits.

Built for Pharos Build Gasless: create a reusable sponsorship tool or app on Atlantic Testnet and prove its quota protection onchain. Activate once, run gasless afterwards.

## The limits, enforced onchain

- **One claim per wallet.** A second claim is refused.
- **Daily cap.** Claims over the cap for that UTC day are refused. The cap is shared across every drop using the same policy, so splitting claims over many drops cannot bypass it.
- **Max gas price.** If the gas price being paid is above the sponsor limit, the claim is refused. The check reads the actual transaction gas price.
- **Expiry.** After the expiry time, the sponsor stops paying and claims are refused.
- **Allowlist.** Only listed wallets can claim, when the allowlist is on.
- **Pause.** The owner can pause sponsorship. Paused claims are refused.

Every refusal carries a reason code, so a judge can see exactly which limit stopped a claim: 1 paused, 2 expired, 3 gas price too high, 4 not allowlisted, 5 already claimed, 6 daily cap reached.

## How it works

1. The sponsor funds a drop and sets the limits once in the policy.
2. The sponsor calls `claimFor(recipient)`. The recipient needs no balance.
3. The policy checks every limit and records the claim. Then the drop pays the recipient.
4. If the payout fails, the whole transaction reverts, so the claim is not burned.

Only the sponsor named in the policy, or the owner, can submit `claimFor`. That stops strangers burning the daily cap by claiming on behalf of allowlisted wallets. A recipient can also call `claim()` directly and pay their own gas.

## Reuse it

Manara is a tool, not only this drop:

- `ManaraPolicy` is the reusable gatekeeper. Any sponsor integration can call `willPay(user, gasPrice)` before paying. It returns true only when every limit passes, plus a reason code when it refuses.
- `ManaraDrop` is one drop using that policy. Deploy more drops against the same policy and the limits still hold across all of them.
- The sponsor address is config, never hardcoded. `policy.setSponsor(address)` plugs in a new sponsor with no redeploy. That is how the Pharos address pack lands when it arrives.

**Honest note on willPay.** No official willPay interface was found in the public Pharos docs checked on 14 Dec 2026. The docs index at docs.pharos.xyz/llms.txt lists network, gas model, Hardhat and Foundry guides, and no sponsored transactions or willPay page. So Manara does not claim to implement an official interface. It ships a clear willPay style policy that a sponsor integration can call, documented as such. If Pharos publishes the official interface with the address pack, the policy is the one place to adapt.

## Network

- Pharos Atlantic Testnet, chain ID 688689
- RPC: https://atlantic.dplabs-internal.com
- Explorer: https://atlantic.pharosscan.xyz/
- Gas model notes from the official docs: opcode pricing aligned with Ethereum, EIP-1559 compatible, set a gas limit with a buffer. See https://docs.pharos.xyz/getting-started/gas-model.md and https://docs.pharos.xyz/getting-started/network/atlantic-testnet.md

Live on Atlantic Testnet. ManaraPolicy 0x32a29928128dc08b128fdA2FAdbf8c99546D8265, ManaraDrop 0xE65C84ff308cc94fE27F0c9f5a95F37F1F1679D8. Proof transactions live in PROOF.md, verified by reading chain state fresh.

## Run it

```bash
npm install
npm test
```

Deploy to Atlantic Testnet, after funding the deployer wallet with test PHRS:

```bash
npm run deploy:atlantic
npm run prove:atlantic
```

Config lives in `config.json`: sponsor, daily cap, max gas price, expiry days, claim amount, allowlist. Test wallet keys live in `.wallets.json`, mode 600, gitignored, never commit them.

The judge page is `site/index.html`, a static page with no build step.

## Security pass, and honest limits

Checked and handled:

- **Reentrancy.** The claim is recorded before payout, the drop has a reentrancy lock, and a test attacker contract that tries to claim again inside the payout gets paid once only.
- **Cap bypass by many drops.** The daily cap and one claim rule live in the shared policy, not in each drop. Tested with two drops on one policy.
- **Burning other wallets claims.** Only authorised drops can record a claim in the policy, and only the sponsor or owner can submit `claimFor`. Tested.
- **Empty drop.** A claim against an unfunded drop refuses without burning the wallet claim. Tested.
- **Gas price check.** Reads the actual transaction gas price, not a number the caller passes in. Tested with a real over limit gas price.
- **Day boundary.** The cap counts by UTC day number, timestamp divided by one day, and resets the next day. Tested.
- **Leftover funds.** The owner can withdraw leftover only after expiry, so the drop cannot be pulled from under recipients mid campaign. Tested.

Limits, plainly:

- **Owner powers.** The owner can change the sponsor, limits, allowlist and pause state, and every change is an onchain event. The owner cannot un-claim a wallet. Judges should read the events, not trust the owner.
- **One claim is forever per policy.** A new campaign that wants the same wallets again needs a new policy. That is deliberate, it is what stops replay across drops.
- **Gasless path needs the sponsor online.** With our own addresses, the sponsor submits and pays. The Pharos address pack may offer a native sponsored path, and the sponsor address plugs in by config either way. Until the pack is in hand, we do not claim the native path is proven.
- **Testnet only.** Test coins have no value. Nothing here has touched real money.

## Tests

16 local tests, all passing, covering: zero balance claim paid by sponsor, willPay answers, second claim refused, daily cap refused and reset next day, not allowlisted refused, expired refused, gas price too high refused, paused refused, stranger cannot submit or burn claims, two drops cannot bypass limits, reentrant claimer paid once, empty drop does not burn a claim, sponsor swap by config, leftover withdrawal only after expiry, owner only config.

Onchain proof is separate from local tests and is recorded in PROOF.md with explorer links, verified by reading chain state fresh after each transaction.
