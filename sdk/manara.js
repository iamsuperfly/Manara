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

const rlpUint = (v) => (BigInt(v) === 0n ? "0x" : ethers.toBeHex(BigInt(v)));
const rlpAddr = (a) => ethers.getAddress(a).toLowerCase();

/// Sign and send a sponsored transaction naming Manara as payer.
/// The sender signs, Manara pays the gas. Check with check() first,
/// so a decline never costs a nonce.
async function sendSponsored(provider, senderWallet, manaraAddress, { to, value = 0n, data = "0x", gasLimit = 150000n, maxFeePerGas }) {
  const nonce = await provider.getTransactionCount(senderWallet.address, "pending");
  const fee = maxFeePerGas || ethers.parseUnits("10", "gwei");
  const fields = [688689n, nonce, 0n, fee, gasLimit, to, value, data];
  const payload = ethers.encodeRlp([
    rlpUint(fields[0]), rlpUint(fields[1]), rlpUint(fields[2]), rlpUint(fields[3]),
    rlpUint(fields[4]), rlpAddr(fields[5]), rlpUint(fields[6]), ethers.hexlify(fields[7]),
    [], rlpAddr(manaraAddress), "0x",
  ]);
  const digest = ethers.keccak256(ethers.concat([new Uint8Array([0x53]), payload]));
  const sig = ethers.Signature.from(senderWallet.signingKey.sign(digest));
  const raw = ethers.hexlify(ethers.concat([new Uint8Array([0x53]), ethers.encodeRlp([
    rlpUint(fields[0]), rlpUint(fields[1]), rlpUint(fields[2]), rlpUint(fields[3]),
    rlpUint(fields[4]), rlpAddr(fields[5]), rlpUint(fields[6]), ethers.hexlify(fields[7]),
    [], rlpAddr(manaraAddress), "0x",
    rlpUint(sig.yParity), rlpUint(sig.r), rlpUint(sig.s),
  ])]));
  const hash = await provider.send("eth_sendRawTransaction", [raw]);
  return hash;
}

module.exports.sendSponsored = sendSponsored;
