const { expect } = require("chai");
const { ethers } = require("hardhat");

const GWEI = 1_000_000_000n;

async function deploy({ dailyCap = 2, maxGasPrice = 50n * GWEI, expirySeconds = 7 * 24 * 3600, allowlist = true, claimAmount = ethers.parseEther("0.01") } = {}) {
  const [owner, sponsor, alice, bob, carol, stranger] = await ethers.getSigners();
  const now = (await ethers.provider.getBlock("latest")).timestamp;
  const Policy = await ethers.getContractFactory("ManaraPolicy");
  const policy = await Policy.deploy(sponsor.address, dailyCap, maxGasPrice, now + expirySeconds, allowlist);
  const Drop = await ethers.getContractFactory("ManaraDrop");
  const drop = await Drop.deploy(await policy.getAddress(), claimAmount);
  await policy.setCaller(await drop.getAddress(), true);
  await drop.fund({ value: ethers.parseEther("1") });
  return { owner, sponsor, alice, bob, carol, stranger, policy, drop, claimAmount };
}

async function expectRevert(promise) {
  try {
    const tx = await promise;
    if (tx && tx.wait) await tx.wait();
    expect.fail("expected revert, call succeeded");
  } catch (e) {
    if (String(e.message).includes("expected revert")) throw e;
  }
}

async function expectRefused(promise, policy, reason) {
  try {
    await promise;
    expect.fail("expected refusal, claim succeeded");
  } catch (e) {
    const data = e.data || e.info?.error?.data || "";
    const parsed = data && data !== "0x" ? policy.interface.parseError(data) : null;
    if (parsed) {
      expect(parsed.name).to.equal("Refused");
      expect(Number(parsed.args[0])).to.equal(reason);
    } else {
      expect(String(e.message)).to.include("Refused");
    }
  }
}

describe("Manara", function () {
  it("sponsor claims for a zero balance recipient, recipient pays nothing", async function () {
    const { sponsor, alice, policy, drop, claimAmount } = await deploy();
    await policy.setAllowlisted(alice.address, true);
    const fresh = ethers.Wallet.createRandom().connect(ethers.provider);
    await policy.setAllowlisted(fresh.address, true);
    expect(await ethers.provider.getBalance(fresh.address)).to.equal(0n);
    const tx = await drop.connect(sponsor).claimFor(fresh.address);
    await tx.wait();
    expect(await ethers.provider.getBalance(fresh.address)).to.equal(claimAmount);
    expect(await policy.hasClaimed(fresh.address)).to.equal(true);
    expect(await policy.totalSponsored()).to.equal(1n);
    expect(await drop.claimCount()).to.equal(1n);
  });

  it("willPay answers before anyone pays", async function () {
    const { alice, stranger, policy } = await deploy();
    await policy.setAllowlisted(alice.address, true);
    let [ok, reason] = await policy.willPay(alice.address, 10n * GWEI);
    expect(ok).to.equal(true); expect(Number(reason)).to.equal(0);
    [ok, reason] = await policy.willPay(stranger.address, 10n * GWEI);
    expect(ok).to.equal(false); expect(Number(reason)).to.equal(4);
    [ok, reason] = await policy.willPay(alice.address, 51n * GWEI);
    expect(ok).to.equal(false); expect(Number(reason)).to.equal(3);
  });

  it("second claim from same wallet is refused (reason 5)", async function () {
    const { sponsor, alice, policy, drop } = await deploy();
    await policy.setAllowlisted(alice.address, true);
    await drop.connect(sponsor).claimFor(alice.address);
    await expectRefused(drop.connect(sponsor).claimFor(alice.address), policy, 5);
    expect(await drop.claimCount()).to.equal(1n);
  });

  it("claim over the daily cap is refused (reason 6), cap resets next day", async function () {
    const { sponsor, alice, bob, carol, policy, drop } = await deploy({ dailyCap: 2 });
    await policy.setAllowlistBatch([alice.address, bob.address, carol.address], true);
    await drop.connect(sponsor).claimFor(alice.address);
    await drop.connect(sponsor).claimFor(bob.address);
    await expectRefused(drop.connect(sponsor).claimFor(carol.address), policy, 6);
    await ethers.provider.send("evm_increaseTime", [24 * 3600]);
    await ethers.provider.send("evm_mine", []);
    await drop.connect(sponsor).claimFor(carol.address);
    expect(await policy.totalSponsored()).to.equal(3n);
  });

  it("not allowlisted wallet is refused (reason 4)", async function () {
    const { sponsor, stranger, policy, drop } = await deploy();
    await expectRefused(drop.connect(sponsor).claimFor(stranger.address), policy, 4);
  });

  it("expired policy refuses (reason 2)", async function () {
    const { sponsor, alice, policy, drop } = await deploy({ expirySeconds: 3600 });
    await policy.setAllowlisted(alice.address, true);
    await ethers.provider.send("evm_increaseTime", [3601]);
    await ethers.provider.send("evm_mine", []);
    await expectRefused(drop.connect(sponsor).claimFor(alice.address), policy, 2);
  });

  it("gas price above the max is refused onchain via tx.gasprice (reason 3)", async function () {
    const { sponsor, alice, policy, drop } = await deploy({ maxGasPrice: 5n * GWEI });
    await policy.setAllowlisted(alice.address, true);
    await expectRefused(
      drop.connect(sponsor).claimFor(alice.address, { gasPrice: 10n * GWEI }),
      policy, 3
    );
    expect(await policy.hasClaimed(alice.address)).to.equal(false);
  });

  it("paused policy refuses (reason 1)", async function () {
    const { sponsor, alice, policy, drop } = await deploy();
    await policy.setAllowlisted(alice.address, true);
    await policy.setActive(false);
    await expectRefused(drop.connect(sponsor).claimFor(alice.address), policy, 1);
  });

  it("stranger cannot submit claimFor and burn the cap", async function () {
    const { alice, stranger, policy, drop } = await deploy();
    await policy.setAllowlisted(alice.address, true);
    await expectRevert(drop.connect(stranger).claimFor(alice.address));
    expect(await policy.hasClaimed(alice.address)).to.equal(false);
  });

  it("nobody can call checkAndConsume directly to burn a claim", async function () {
    const { alice, stranger, policy } = await deploy();
    await expectRevert(policy.connect(stranger).checkAndConsume(alice.address));
    expect(await policy.hasClaimed(alice.address)).to.equal(false);
  });

  it("two drops sharing one policy cannot bypass the cap or one claim rule", async function () {
    const { sponsor, alice, bob, carol, policy, drop } = await deploy({ dailyCap: 2 });
    const Drop = await ethers.getContractFactory("ManaraDrop");
    const drop2 = await Drop.deploy(await policy.getAddress(), ethers.parseEther("0.01"));
    await policy.setCaller(await drop2.getAddress(), true);
    await drop2.fund({ value: ethers.parseEther("1") });
    await policy.setAllowlistBatch([alice.address, bob.address, carol.address], true);
    await drop.connect(sponsor).claimFor(alice.address);
    await expectRefused(drop2.connect(sponsor).claimFor(alice.address), policy, 5);
    await drop2.connect(sponsor).claimFor(bob.address);
    await expectRefused(drop.connect(sponsor).claimFor(carol.address), policy, 6);
  });

  it("reentrant claim during payout gets paid once only", async function () {
    const { policy, drop, claimAmount } = await deploy({ allowlist: false });
    const Attacker = await ethers.getContractFactory("ReentrantClaimer");
    const attacker = await Attacker.deploy(await drop.getAddress());
    await attacker.attack();
    expect(await attacker.tried()).to.equal(true);
    expect(await ethers.provider.getBalance(await attacker.getAddress())).to.equal(claimAmount);
    expect(await policy.totalSponsored()).to.equal(1n);
  });

  it("empty drop refuses without burning the claim", async function () {
    const { owner, sponsor, alice, policy } = await deploy();
    const Drop = await ethers.getContractFactory("ManaraDrop");
    const empty = await Drop.deploy(await policy.getAddress(), ethers.parseEther("0.01"));
    await policy.setCaller(await empty.getAddress(), true);
    await policy.setAllowlisted(alice.address, true);
    await expectRevert(empty.connect(sponsor).claimFor(alice.address));
    expect(await policy.hasClaimed(alice.address)).to.equal(false);
    await empty.connect(owner).fund({ value: ethers.parseEther("0.1") });
    await empty.connect(sponsor).claimFor(alice.address);
    expect(await policy.hasClaimed(alice.address)).to.equal(true);
  });

  it("sponsor can be swapped by config, old sponsor loses claimFor", async function () {
    const { sponsor, alice, bob, policy, drop } = await deploy();
    await policy.setAllowlisted(alice.address, true);
    await policy.setSponsor(bob.address);
    await expectRevert(drop.connect(sponsor).claimFor(alice.address));
    await drop.connect(bob).claimFor(alice.address);
    expect(await policy.hasClaimed(alice.address)).to.equal(true);
  });

  it("owner cannot withdraw leftover before expiry, can after", async function () {
    const { owner, drop } = await deploy({ expirySeconds: 3600 });
    await expectRevert(drop.withdrawLeftover(owner.address));
    await ethers.provider.send("evm_increaseTime", [3601]);
    await ethers.provider.send("evm_mine", []);
    const before = await ethers.provider.getBalance(owner.address);
    const tx = await drop.withdrawLeftover(owner.address);
    const receipt = await tx.wait();
    const gas = receipt.gasUsed * receipt.gasPrice;
    const after = await ethers.provider.getBalance(owner.address);
    expect(after).to.equal(before - gas + ethers.parseEther("1"));
  });

  it("only owner changes config", async function () {
    const { stranger, policy } = await deploy();
    await expectRevert(policy.connect(stranger).setSponsor(stranger.address));
    await expectRevert(policy.connect(stranger).setActive(false));
    await expectRevert(policy.connect(stranger).setAllowlisted(stranger.address, true));
  });
});
