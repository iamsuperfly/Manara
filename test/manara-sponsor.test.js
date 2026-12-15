const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Manara willPay sponsor", function () {
  let manara, owner, user, other;
  const REGISTRY = "0x6971878d08a820dcd2ac83a879752788ade4f6c5";
  const TARGET = "0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983";

  function ctx(sender, overrides = {}) {
    return {
      chainId: 31337,
      sender,
      nonce: 0,
      gasLimit: 100000,
      maxFeePerGas: ethers.parseUnits("10", "gwei"),
      effectivePriorityFeePerGas: 0,
      calls: [{ to: TARGET, value: 0, data: "0x" }],
      payerData: "0x",
      ...overrides,
    };
  }

  beforeEach(async function () {
    [owner, user, other] = await ethers.getSigners();
    const Manara = await ethers.getContractFactory("Manara");
    manara = await Manara.deploy(REGISTRY, 2, ethers.parseEther("0.01"), ethers.parseUnits("10", "gwei"), 200000);
  });

  it("approves a clean call and charges per sender quota", async function () {
    expect(await manara.connect(user).willPay.staticCall(ctx(user.address))).to.equal(true);
    await manara.connect(user).willPay(ctx(user.address));
    expect(await manara.usedCount(user.address)).to.equal(1n);
    expect(await manara.usedBudget(user.address)).to.equal(100000n * ethers.parseUnits("10", "gwei"));
    expect(await manara.remainingCount(user.address)).to.equal(1n);
  });

  it("declines sender mismatch, explain says why", async function () {
    const [reason] = await manara.connect(other).explain(ctx(user.address));
    expect(reason).to.equal(2n);
    expect(await manara.connect(other).willPay.staticCall(ctx(user.address))).to.equal(false);
  });

  it("declines over count limit", async function () {
    await manara.connect(user).willPay(ctx(user.address));
    await manara.connect(user).willPay(ctx(user.address, { nonce: 1 }));
    const [reason] = await manara.connect(user).explain(ctx(user.address, { nonce: 2 }));
    expect(reason).to.equal(7n);
  });

  it("declines over budget limit", async function () {
    const big = ctx(user.address, { gasLimit: 200000, maxFeePerGas: ethers.parseUnits("10", "gwei") });
    await manara.connect(user).willPay(big);
    await manara.connect(user).willPay(big);
    await manara.connect(user).willPay(big);
    await manara.connect(user).willPay(big);
    await manara.connect(user).willPay(big);
    const [reason] = await manara.connect(user).explain(ctx(user.address));
    expect(reason).to.be.oneOf([7n, 8n]);
  });

  it("declines gas price and gas limit over caps", async function () {
    let [reason] = await manara.connect(user).explain(ctx(user.address, { maxFeePerGas: ethers.parseUnits("11", "gwei") }));
    expect(reason).to.equal(4n);
    [reason] = await manara.connect(user).explain(ctx(user.address, { gasLimit: 200001 }));
    expect(reason).to.equal(5n);
  });

  it("declines unlisted target when restricted, approves listed", async function () {
    await manara.setConfig(2, ethers.parseEther("0.01"), ethers.parseUnits("10", "gwei"), 200000, true);
    let [reason] = await manara.connect(user).explain(ctx(user.address));
    expect(reason).to.equal(6n);
    await manara.setTarget(TARGET, true);
    [reason] = await manara.connect(user).explain(ctx(user.address));
    expect(reason).to.equal(0n);
  });

  it("paused sponsor declines cleanly", async function () {
    await manara.setSponsoring(false);
    const [reason] = await manara.connect(user).explain(ctx(user.address));
    expect(reason).to.equal(1n);
  });

  it("quota is per sender, one wallet cannot burn another", async function () {
    await manara.connect(user).willPay(ctx(user.address));
    await manara.connect(user).willPay(ctx(user.address, { nonce: 1 }));
    expect(await manara.connect(other).willPay.staticCall(ctx(other.address))).to.equal(true);
  });

  it("only owner changes config", async function () {
    let reverted = false;
    try { await manara.connect(user).setSponsoring(false); } catch (e) { reverted = true; }
    expect(reverted).to.equal(true);
  });
});
