const { ethers } = require("hardhat");
const fs = require("fs");
const config = require("../config.json");

async function main() {
  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Deployer", deployer.address, "balance", ethers.formatEther(balance));

  // Preflight, so a short balance stops us before a half finished deploy.
  // Measured locally 14 Dec 2026: deploy plus setup is about 1.71M gas,
  // and the sponsor needs its own gas money for claimFor and for the
  // refused claims in the proof, because the sponsor is the sender there.
  const fee = await ethers.provider.getFeeData();
  const gasPrice = fee.gasPrice ?? 10_000_000_000n;
  const sponsorBalance = await ethers.provider.getBalance(config.sponsor);
  const sponsorTarget = ethers.parseEther(config.sponsorGasEther || "0.005");
  const sponsorTopUp = sponsorBalance >= sponsorTarget ? 0n : sponsorTarget - sponsorBalance;
  const needed =
    1_900_000n * gasPrice +
    ethers.parseEther(config.fundAmountEther) +
    sponsorTopUp;
  console.log("Sponsor", config.sponsor, "balance", ethers.formatEther(sponsorBalance));
  console.log("Needed for deploy, setup, drop fund and sponsor gas:", ethers.formatEther(needed), "PHRS");
  if (balance < needed) {
    throw new Error(
      "Deployer balance " + ethers.formatEther(balance) + " PHRS is below the " +
      ethers.formatEther(needed) + " PHRS needed. Fund it first, see PROOF.md. Nothing was deployed."
    );
  }

  const now = (await ethers.provider.getBlock("latest")).timestamp;
  const expiry = now + config.expiryDays * 24 * 3600;
  const Policy = await ethers.getContractFactory("ManaraPolicy");
  const policy = await Policy.deploy(
    config.sponsor,
    config.dailyCap,
    BigInt(config.maxGasPriceGwei) * 1_000_000_000n,
    expiry,
    config.allowlistEnabled
  );
  await policy.waitForDeployment();
  const policyAddress = await policy.getAddress();
  console.log("ManaraPolicy", policyAddress, policy.deploymentTransaction().hash);

  const Drop = await ethers.getContractFactory("ManaraDrop");
  const drop = await Drop.deploy(policyAddress, ethers.parseEther(config.claimAmountEther));
  await drop.waitForDeployment();
  const dropAddress = await drop.getAddress();
  console.log("ManaraDrop", dropAddress, drop.deploymentTransaction().hash);

  let tx = await policy.setCaller(dropAddress, true);
  console.log("setCaller", tx.hash); await tx.wait();
  tx = await policy.setAllowlistBatch(config.allowlist, true);
  console.log("setAllowlistBatch", tx.hash); await tx.wait();
  tx = await drop.fund({ value: ethers.parseEther(config.fundAmountEther) });
  console.log("fund", tx.hash); await tx.wait();
  if (sponsorTopUp > 0n) {
    tx = await deployer.sendTransaction({ to: config.sponsor, value: sponsorTopUp });
    console.log("sponsor gas top up", ethers.formatEther(sponsorTopUp), tx.hash); await tx.wait();
  }

  const out = {
    network: config.network, chainId: config.chainId, explorer: config.explorer,
    policy: policyAddress, drop: dropAddress, sponsor: config.sponsor,
    expiry, deployedAt: new Date().toISOString(),
    deployTxs: { policy: policy.deploymentTransaction().hash, drop: drop.deploymentTransaction().hash },
  };
  fs.writeFileSync("deployments.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
