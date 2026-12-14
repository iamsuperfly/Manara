require("@nomicfoundation/hardhat-ethers");
const fs = require("fs");
const path = require("path");

// Test wallets live outside git in .wallets.json (mode 600). Never commit.
let atlanticAccounts = [];
const walletFile = path.join(__dirname, ".wallets.json");
if (fs.existsSync(walletFile)) {
  const wallets = JSON.parse(fs.readFileSync(walletFile, "utf8"));
  atlanticAccounts = Object.values(wallets).map((w) => w.privateKey);
}

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    atlantic: {
      url: "https://atlantic.dplabs-internal.com",
      chainId: 688689,
      accounts: atlanticAccounts,
    },
  },
};
