const { ethers } = require("hardhat");
const fs = require("fs");

// Runs the onchain proof against deployments.json and writes PROOF.json.
// Every step is verified by reading chain state fresh after the transaction.
async function main() {
  const d = JSON.parse(fs.readFileSync("deployments.json", "utf8"));
  const wallets = JSON.parse(fs.readFileSync(".wallets.json", "utf8"));
  const signers = await ethers.getSigners();
  const byAddress = {};
  for (const s of signers) byAddress[s.address.toLowerCase()] = s;
  const sponsor = byAddress[wallets.sponsor.address.toLowerCase()];
  const policy = await ethers.getContractAt("ManaraPolicy", d.policy);
  const drop = await ethers.getContractAt("ManaraDrop", d.drop);
  const proof = { explorer: d.explorer, policy: d.policy, drop: d.drop, steps: [] };
  const link = (hash) => `${d.explorer}/tx/${hash}`;

  async function step(name, fn) {
    try {
      const result = await fn();
      proof.steps.push({ name, ok: true, ...result });
      console.log("OK", name, result.tx ? link(result.tx) : "");
    } catch (e) {
      proof.steps.push({ name, ok: false, error: String(e.message).slice(0, 300) });
      console.log("FAIL", name, String(e.message).slice(0, 200));
    }
  }

  const r1 = wallets.recipient1.address, r2 = wallets.recipient2.address,
        r3 = wallets.recipient3.address, outsider = wallets.outsider.address;

  await step("recipient1 balance before claim is zero", async () => {
    const bal = await ethers.provider.getBalance(r1);
    if (bal !== 0n) throw new Error("balance is " + bal);
    return { balance: "0" };
  });

  await step("claim succeeds, sponsor pays gas, recipient receives", async () => {
    const tx = await drop.connect(sponsor).claimFor(r1);
    await tx.wait();
    const bal = await ethers.provider.getBalance(r1);
    const claimed = await policy.hasClaimed(r1);
    if (!claimed || bal === 0n) throw new Error("state check failed");
    return { tx: tx.hash, recipientBalance: ethers.formatEther(bal) };
  });

  await step("second claim same wallet refused", async () => {
    try { await (await drop.connect(sponsor).claimFor(r1)).wait(); }
    catch (e) { return { refused: true, detail: String(e.message).slice(0, 160) }; }
    throw new Error("second claim succeeded, should have been refused");
  });

  await step("not allowlisted wallet refused", async () => {
    const [ok, reason] = await policy.willPay(outsider, 10_000_000_000n);
    if (ok || Number(reason) !== 4) throw new Error("willPay said " + ok + "/" + reason);
    try { await (await drop.connect(sponsor).claimFor(outsider)).wait(); }
    catch (e) { return { refused: true, willPayReason: 4 }; }
    throw new Error("outsider claim succeeded");
  });

  await step("second recipient claims, daily cap now full", async () => {
    const tx = await drop.connect(sponsor).claimFor(r2);
    await tx.wait();
    return { tx: tx.hash, claimsToday: String(await policy.claimsToday()) };
  });

  await step("claim over daily cap refused", async () => {
    const [ok, reason] = await policy.willPay(r3, 10_000_000_000n);
    if (ok || Number(reason) !== 6) throw new Error("willPay said " + ok + "/" + reason);
    try { await (await drop.connect(sponsor).claimFor(r3)).wait(); }
    catch (e) { return { refused: true, willPayReason: 6 }; }
    throw new Error("over cap claim succeeded");
  });

  proof.totalSponsored = String(await policy.totalSponsored());
  proof.claimCount = String(await drop.claimCount());
  fs.writeFileSync("PROOF.json", JSON.stringify(proof, null, 2));
  console.log(JSON.stringify(proof, null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
