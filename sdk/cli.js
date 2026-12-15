#!/usr/bin/env node
// Usage: node sdk/cli.js check <manara> <sender> <target> [gasLimit] [gasPriceGwei]
const { ethers } = require("ethers");
const { check } = require("./manara");

async function main() {
  const [cmd, manara, sender, target, gasLimit = "100000", gwei = "10"] = process.argv.slice(2);
  if (cmd !== "check" || !manara || !sender || !target) {
    console.log("Usage: node sdk/cli.js check <manara> <sender> <target> [gasLimit] [gasPriceGwei]");
    process.exit(1);
  }
  const provider = new ethers.JsonRpcProvider(process.env.PHAROS_RPC_URL || "https://atlantic.dplabs-internal.com");
  const nonce = await provider.getTransactionCount(sender, "pending");
  const result = await check(provider, manara, {
    sender, nonce, gasLimit: BigInt(gasLimit),
    maxFeePerGas: ethers.parseUnits(gwei, "gwei"), to: target,
  });
  console.log(JSON.stringify({
    approved: result.approved,
    reason: result.reason,
    reservedPros: ethers.formatEther(result.reservedWei),
    remainingCount: result.remainingCount.toString(),
    remainingBudgetPros: ethers.formatEther(result.remainingBudget),
    sponsorLockedPros: ethers.formatEther(result.lockedBalance),
  }, null, 2));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
