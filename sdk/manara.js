// Manara SDK: ask before you send, so a decline never costs a nonce.
const { ethers } = require("ethers");

const REASONS = {
  0: "approved",
  1: "sponsor is paused",
  2: "sender mismatch",
  3: "wrong chain",
  4: "gas price above sponsor cap",
  5: "gas limit above sponsor cap",
  6: "target not allowed by sponsor",
  7: "per wallet count limit reached",
  8: "per wallet budget limit reached",
  9: "no calls in transaction",
};

const ABI = [
  "function explain((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) view returns (uint8 reason, uint256 reservedWei)",
  "function remainingCount(address) view returns (uint64)",
  "function remainingBudget(address) view returns (uint256)",
  "function lockedBalance() view returns (uint256)",
  "function sponsoring() view returns (bool)",
];

function contextFor({ sender, nonce, gasLimit, maxFeePerGas, to, value = 0n, data = "0x" }) {
  return {
    chainId: 688689n,
    sender,
    nonce,
    gasLimit,
    maxFeePerGas,
    effectivePriorityFeePerGas: 0n,
    calls: [{ to, value, data }],
    payerData: "0x",
  };
}

async function check(provider, manaraAddress, tx) {
  const manara = new ethers.Contract(manaraAddress, ABI, provider);
  const ctx = contextFor(tx);
  const [reason, reservedWei] = await manara.explain(ctx, { from: tx.sender });
  return {
    approved: Number(reason) === 0,
    reason: REASONS[Number(reason)] || `reason ${reason}`,
    reservedWei,
    remainingCount: await manara.remainingCount(tx.sender),
    remainingBudget: await manara.remainingBudget(tx.sender),
    lockedBalance: await manara.lockedBalance(),
  };
}

module.exports = { check, contextFor, REASONS, ABI };
