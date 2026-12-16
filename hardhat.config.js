require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-verify");

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  etherscan: {
    apiKey: { atlantic: "no-key-needed" },
    customChains: [{
      network: "atlantic",
      chainId: 688689,
      urls: {
        apiURL: "https://api.socialscan.io/pharos-atlantic-testnet/v1/explorer/command_api/contract",
        browserURL: "https://atlantic.pharosscan.xyz",
      },
    }],
  },
  networks: {
    atlantic: {
      url: "https://atlantic.dplabs-internal.com",
      chainId: 688689,
      accounts: [],
    },
  },
};
