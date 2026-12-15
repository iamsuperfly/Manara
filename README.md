# Manara

Claim with zero balance. The sponsor pays the gas, the policy sets the limits.

Manara is a willPay sponsor policy for Pharos sponsored transactions. A sponsor locks funds in SponsorRegistry and sets per wallet limits in Manara: how many transactions, how much budget, gas price cap, gas limit cap, and optionally which contracts may be called. Users send transactions with Manara as payer. The node asks Manara `willPay` before the target call, and gas is paid from the locked balance only when Manara approves.

Quota is stored per sender, so sponsored transactions from different wallets never serialise each other. `explain(ctx)` returns the exact reason before sending, so a decline never costs a user a nonce.

Live page: https://manara-gasless.vercel.app

Contract on Atlantic testnet, source verified: https://atlantic.pharosscan.xyz/address/0x11F43E926806848315DB55a1d10F3602bc1806dc#code

Proof: [SUBMISSION_PROOF.md](SUBMISSION_PROOF.md)

## Use it

Check a wallet before sending:

```bash
node sdk/cli.js check 0x11F43E926806848315DB55a1d10F3602bc1806dc <sender> <target>
```

Or from code:

```js
const { check } = require("./sdk/manara");
const result = await check(provider, manaraAddress, {
  sender, nonce, gasLimit: 100000n,
  maxFeePerGas: ethers.parseUnits("10", "gwei"),
  to: target,
});
// result.approved, result.reason, result.remainingCount, result.remainingBudget
```

Run your own sponsor: deploy `contracts/Manara.sol` with your limits, call `setRegistryCap`, then `fund()` to lock balance in SponsorRegistry. Fund before enabling sponsorship.

## Limits, honestly

- Quota is charged when Manara agrees to pay, even if the target call later reverts. That is how sponsored transactions work on Pharos.
- A decline still costs the sender a nonce and gas if sent without checking first. That is why `explain` exists.
- The owner can change limits and pause sponsorship. Every change is an onchain event.
- Testnet only.
