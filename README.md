# Manara, Pharos Gas Sponsor

### Claim with zero balance. The sponsor pays the gas, the policy sets the limits.

**A willPay sponsor policy for Pharos sponsored transactions, live and funded on Atlantic testnet.** A sponsor locks funds in SponsorRegistry and sets per wallet limits in Manara: how many transactions, how much budget, gas price cap, gas limit cap, and optionally which contracts may be called. Users send transactions with Manara as payer, even with zero balance. The node asks Manara `willPay` before the target call, and gas is paid from the locked balance only when Manara approves. Quota is stored per sender, so sponsored transactions from different wallets never serialise each other. `explain(ctx)` returns the exact reason before sending, so a decline never costs a user a nonce.

[![Solidity](https://img.shields.io/badge/Solidity-0.8.24-000000?style=flat-square&logo=solidity)](https://soliditylang.org/) [![Pharos Atlantic](https://img.shields.io/badge/Pharos-Atlantic_Testnet-1B2A4A?style=flat-square)](https://atlantic.pharosscan.xyz/address/0x11F43E926806848315DB55a1d10F3602bc1806dc#code) [![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

**Funded sponsor · Per wallet quota · Explain before you send · SDK and CLI · Source verified**

Built for **Build Gasless on Pharos, Track 1: Custom willPay Policy Contract**

### [Contract on PharosScan](https://atlantic.pharosscan.xyz/address/0x11F43E926806848315DB55a1d10F3602bc1806dc#code) · [Submission proof](SUBMISSION_PROOF.md) · [GitHub](https://github.com/iamsuperfly/Manara)

---

## Table of contents

- The 60-second pitch
- How it works
- Why Pharos
- Contract
- Policy model
- Explain, the reason before you send
- SDK and CLI
- Quick start
- Run your own sponsor
- Proof
- Hackathon alignment
- Limits, honestly
- License

---

## The 60-second pitch

Gasless fails in one place: the sponsor. Pay for everyone with no limits and one script drains the vault by morning. Lock it down with an allowlist and real users with zero balance are turned away at the door.

Manara is the middle that holds. The sponsor sets the limits once, onchain, and the contract enforces them on every transaction:

1. **User sends with zero balance.** The transaction names Manara as payer. The user signs, Manara pays the gas.
2. **Node asks Manara first.** Before the target call runs, the node calls `willPay` with the real sender and the real transaction. Manara checks count, budget, gas price, gas limit and target, then answers yes or no.
3. **Quota charges only on yes.** Approved transactions charge the sender's count and budget, even if the target later reverts, because the sponsor really paid. Declines charge nothing and return a reason you can read before sending.

Per wallet limits mean one wallet cannot burn another wallet's share, and per sender storage means a popular sponsor does not serialise every transaction it pays for. That is the whole product: pay people's gas without getting drained.

---

## How it works

| Step | What happens | Onchain? |
| --- | --- | --- |
| **Check** | Builder or user calls `explain(ctx)` with the exact transaction fields. It returns approved, or the reason: paused, sender mismatch, gas price too high, gas limit too high, target not allowed, count limit, budget limit. No nonce spent. | Read only |
| **Send** | User signs a sponsored transaction naming Manara as payer and sends it. Sender balance can be zero. | Yes, sponsored transaction |
| **Decide** | The node builds the payment context from the signed transaction and calls Manara `willPay` as the real sender. Manara trusts `msg.sender`, never the context alone. | Yes, `willPay` |
| **Charge** | On yes, Manara writes the sender's count and reserved budget, `gasLimit × maxFeePerGas`, and emits `Sponsored`. Writes are kept only on the yes path. | Yes |
| **Settle** | Target call runs. Gas is paid from Manara's locked balance in SponsorRegistry. Sender balance moves only by any value they sent themselves. | Yes |

If Manara declines, the transaction is still included and the sender pays gas up to the decline. That is why `explain` exists: check first, never pay for a no.

---

## Why Pharos

- **Sponsored transactions are native.** The payer is part of the transaction itself, the sender stays `msg.sender`, keeps its own nonce, and only the gas payer changes. No relayer holding user funds, no meta transaction wrapper.
- **The node calls your policy.** `willPay` runs before the target call with a context built from the signed transaction, so the sponsor decides on the real transaction, not a promise about it.
- **SponsorRegistry holds the money.** Locked balance, gas price cap and withdrawal delay are enforced by the registry. Manara holds policy, the registry holds funds.
- **Parallel execution rewards clean storage.** Pharos runs transactions in parallel and detects conflicts per storage slot. Manara writes quota per sender, so different users never conflict. A single global counter would serialise the whole sponsor.

---

## Contract

| | |
| --- | --- |
| **Address** | `0x11F43E926806848315DB55a1d10F3602bc1806dc` |
| **Chain** | Pharos Atlantic testnet, chain ID 688689 |
| **Verified** | [PharosScan](https://atlantic.pharosscan.xyz/address/0x11F43E926806848315DB55a1d10F3602bc1806dc#code), source verified |
| **SponsorRegistry** | `0x6971878d08a820dcd2ac83a879752788ade4f6c5` |
| **Locked balance** | 205 PROS locked after Track 1 funding review, see [SUBMISSION_PROOF.md](SUBMISSION_PROOF.md) |
| **Registry gas cap** | 10 gwei |

---

## Policy model

Limits are set by the sponsor owner and enforced onchain. Every change is an event.

| Limit | Live value | What it stops |
| --- | --- | --- |
| Transactions per wallet | 20 | One wallet looping sponsored calls forever |
| Budget per wallet | 0.005 PROS reserved | One wallet eating the vault in a few heavy calls |
| Gas price cap | 10 gwei | Sponsoring at a price the sponsor never agreed to |
| Gas limit cap | 200000 | Oversized transactions reserving budget they do not need |
| Target allowlist | Off, switchable | Sponsoring calls to contracts the sponsor does not trust |
| Pause | Owner switch | Sponsoring while something is wrong |

Budget reserves the worst case, `gasLimit × maxFeePerGas`, at approval. Settlement charges actual gas used. Count and budget are per sender, so limits follow the wallet, not the crowd.

---

## Explain, the reason before you send

`explain(ctx)` runs the same checks as `willPay` without spending quota, and returns a reason code:

| Code | Meaning |
| --- | --- |
| 0 | Approved |
| 1 | Sponsor is paused |
| 2 | Sender mismatch, context sender is not the caller |
| 3 | Wrong chain |
| 4 | Gas price above sponsor cap |
| 5 | Gas limit above sponsor cap |
| 6 | Target not allowed by sponsor |
| 7 | Per wallet count limit reached |
| 8 | Per wallet budget limit reached |
| 9 | No calls in transaction |

Declines return `false`, never revert, so callers always get a clean answer.

---

## SDK and CLI

Check a wallet before sending:

```bash
node sdk/cli.js check 0x11F43E926806848315DB55a1d10F3602bc1806dc <sender> <target>
```

It prints approved or the reason, reserved PROS, remaining count, remaining budget and the sponsor locked balance, read live from chain.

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

Send sponsored, after checking:

```js
const { sendSponsored } = require("./sdk/manara");
const hash = await sendSponsored(provider, senderWallet, manaraAddress, {
  to: target, data: calldata, gasLimit: 150000n,
});
```

---

## Quick start

```bash
npm ci
npx hardhat test
node sdk/cli.js check 0x11F43E926806848315DB55a1d10F3602bc1806dc <sender> <target>
```

9 tests passing: willPay approval and quota charge, sender mismatch, count limit, budget limit, gas price and gas limit caps, target allowlist, pause, per sender isolation, owner only config.

---

## Run your own sponsor

1. Deploy `contracts/Manara.sol` with the SponsorRegistry address and your limits.
2. Verify the source on PharosScan.
3. Call `setRegistryCap` with your gas price cap. Remember the cap sets the water level: about 200 PROS locked at 10 gwei, about 400 at 20 gwei.
4. Call `fund()` to lock balance in SponsorRegistry. Fund before enabling sponsorship.
5. Point your users at Manara as payer, and check with `explain` or the CLI before sending.

Withdrawal is all or nothing through the registry, with its delay, and the sponsor pays nothing new while an exit is pending.

---

## Proof

Full hashes in [SUBMISSION_PROOF.md](SUBMISSION_PROOF.md). In short:

- **Funded after review.** 205 PROS locked in SponsorRegistry for Manara, registry cap set to 10 gwei.
- **Sponsored through Manara itself.** Account B sent naming Manara as payer, status success, sender balance unchanged, Manara paid the gas and charged B one count and 0.0015 PROS of budget.
- **Account B control.** Successful sponsored transaction against ChallengeSponsor, sender paid no gas.
- **Boundaries.** Zero quota Account C declined and charged to sender. Tampered call from Account A declined, budget intact. Approved then target reverts: quota still spent, payer still pays.

---

## Hackathon alignment

Build Gasless on Pharos, Track 1: Custom willPay Policy Contract. The deliverable is one reusable sponsor policy, proven on Atlantic testnet: a funded, verified `willPay` contract with per wallet quota protection, an explain path so declines cost nothing, SDK and CLI for builders, and onchain proof of the control transaction and boundaries. Source, proof and evidence are in this repo. No private keys, no env files.

---

## Limits, honestly

- Quota is charged when Manara agrees to pay, even if the target call later reverts. That is how sponsored transactions work on Pharos, and the proof shows it.
- A decline still costs the sender a nonce and gas if sent without checking first. That is why `explain` exists.
- Budget reserves worst case gas at approval, so a wallet can hit its budget limit before spending that much in actual gas. Size limits with that in mind.
- The owner can change limits and pause sponsorship. Every change is an onchain event.
- Testnet only.

---

## License

MIT
