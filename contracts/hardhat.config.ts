import { defineConfig } from "hardhat/config";
import hardhatToolboxViemPlugin from "@nomicfoundation/hardhat-toolbox-viem";

const LOCAL_CHAIN_ID = Number(process.env.CHAIN_ID || 31339);

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin],
  solidity: {
    version: "0.8.24",
    settings: {
      evmVersion: "cancun",
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: true,
    },
  },
  paths: {
    sources: "./src",
    tests: "./test/hardhat",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  networks: {
    default: {
      type: "edr-simulated",
      chainId: LOCAL_CHAIN_ID,
    },
    localhost: {
      type: "http",
      url: process.env.RPC_URL || "http://127.0.0.1:8547",
      chainId: LOCAL_CHAIN_ID,
    },
  },
});
