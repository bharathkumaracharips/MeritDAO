import fs from "node:fs";
import path from "node:path";
import { network } from "hardhat";
import { keccak256, parseEther, toHex, zeroAddress, zeroHash } from "viem";

const ROLES = {
  ENGINE_ROLE: keccak256(toHex("ENGINE_ROLE")),
  DECAY_MANAGER_ROLE: keccak256(toHex("DECAY_MANAGER_ROLE")),
  DISPUTE_MANAGER_ROLE: keccak256(toHex("DISPUTE_MANAGER_ROLE")),
  REVIEWER_ROLE: keccak256(toHex("REVIEWER_ROLE")),
  SETTLER_ROLE: keccak256(toHex("SETTLER_ROLE")),
};

async function main() {
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [deployer] = await viem.getWalletClients();
  const admin = deployer.account.address;
  const chainId = await publicClient.getChainId();

  console.log(`Deploying MeritDAO contracts with ${admin} on chainId ${chainId}...`);

  const membershipRegistry = await viem.deployContract("MembershipRegistry", [admin]);
  const reputationToken = await viem.deployContract("ReputationToken", [admin]);
  const contributionRegistry = await viem.deployContract("ContributionRegistry", [
    admin,
    membershipRegistry.address,
  ]);

  const easAddress = (process.env.EAS_CONTRACT_ADDRESS as `0x${string}` | undefined) || zeroAddress;
  const easSchemaUid = (process.env.EAS_SCHEMA_UID as `0x${string}` | undefined) || zeroHash;

  const contributionVerifier = await viem.deployContract("ContributionVerifier", [
    admin,
    contributionRegistry.address,
    reputationToken.address,
    easAddress,
    easSchemaUid,
  ]);

  const reputationDecayManager = await viem.deployContract("ReputationDecayManager", [
    admin,
    reputationToken.address,
  ]);
  const reputationDelegation = await viem.deployContract("ReputationDelegation", [
    admin,
    reputationToken.address,
  ]);
  const disputeManager = await viem.deployContract("DisputeManager", [
    admin,
    contributionRegistry.address,
    reputationToken.address,
  ]);

  const minTimelockDelay = 48n * 60n * 60n; // 48 hours
  const governanceTimelock = await viem.deployContract("GovernanceTimelock", [
    minTimelockDelay,
    [],
    [zeroAddress],
    admin,
  ]);

  const reputationVotesAdapter = await viem.deployContract("ReputationVotesAdapter", [
    reputationToken.address,
    reputationDelegation.address,
  ]);

  const reputationGovernor = await viem.deployContract("ReputationGovernor", [
    reputationVotesAdapter.address,
    governanceTimelock.address,
    7200, // votingDelay (blocks)
    36000, // votingPeriod (blocks)
    parseEther("500"), // proposalThreshold
    4n, // quorumPercentage (4%)
  ]);

  const daoTreasury = await viem.deployContract("DAOTreasury", [admin]);
  const projectProofTree = await viem.deployContract("ProjectProofTree", [admin]);

  // Wire protocol roles
  await daoTreasury.write.setProofTree([projectProofTree.address]);
  await daoTreasury.write.grantRole([ROLES.SETTLER_ROLE, disputeManager.address]);
  await projectProofTree.write.grantRole([ROLES.SETTLER_ROLE, daoTreasury.address]);
  await reputationToken.write.grantRole([ROLES.ENGINE_ROLE, contributionVerifier.address]);
  await reputationToken.write.grantRole([ROLES.DECAY_MANAGER_ROLE, reputationDecayManager.address]);
  await reputationToken.write.grantRole([ROLES.DISPUTE_MANAGER_ROLE, disputeManager.address]);
  await contributionRegistry.write.grantRole([ROLES.REVIEWER_ROLE, contributionVerifier.address]);
  await contributionRegistry.write.grantRole([ROLES.REVIEWER_ROLE, disputeManager.address]);

  const proposerRole = await governanceTimelock.read.PROPOSER_ROLE();
  await governanceTimelock.write.grantRole([proposerRole, reputationGovernor.address]);

  // Register initial contribution categories on-chain
  const defaultCategories = [
    { key: "CAT_DEV", name: "Core Development", base: "500", cap: "3000" },
    { key: "CAT_SEC", name: "Security & Auditing", base: "1000", cap: "5000" },
    { key: "CAT_GOV", name: "Governance & Ops", base: "200", cap: "1000" },
    { key: "CAT_DOC", name: "Documentation & Specs", base: "250", cap: "1500" },
    { key: "CAT_COMM", name: "Community Growth", base: "100", cap: "800" },
  ];

  for (const cat of defaultCategories) {
    await contributionRegistry.write.registerCategory([
      keccak256(toHex(cat.key)),
      cat.name,
      parseEther(cat.base),
      5000n,
      20000n,
      5000n,
      30000n,
      parseEther(cat.cap),
    ]);
  }

  const contracts = {
    MembershipRegistry: membershipRegistry.address,
    ReputationToken: reputationToken.address,
    ContributionRegistry: contributionRegistry.address,
    ContributionVerifier: contributionVerifier.address,
    ReputationDecayManager: reputationDecayManager.address,
    ReputationDelegation: reputationDelegation.address,
    DisputeManager: disputeManager.address,
    GovernanceTimelock: governanceTimelock.address,
    ReputationVotesAdapter: reputationVotesAdapter.address,
    ReputationGovernor: reputationGovernor.address,
    DAOTreasury: daoTreasury.address,
    ProjectProofTree: projectProofTree.address,
  };

  const repoRoot = path.resolve(import.meta.dirname, "..", "..");
  const rpcUrl = process.env.RPC_URL || "http://127.0.0.1:8547";

  // 1. Write root deployments.json
  const manifest = {
    chainId,
    rpcUrl,
    deployer: admin,
    timestamp: new Date().toISOString(),
    contracts,
  };
  fs.writeFileSync(
    path.join(repoRoot, "deployments.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );

  // 2. Wire frontend/.env.local
  const frontendEnv = [
    `NEXT_PUBLIC_API_URL=${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"}`,
    `NEXT_PUBLIC_RPC_URL=${rpcUrl}`,
    `NEXT_PUBLIC_CHAIN_ID=${chainId}`,
    `NEXT_PUBLIC_CONTRIBUTION_REGISTRY_ADDRESS=${contracts.ContributionRegistry}`,
    `NEXT_PUBLIC_CONTRIBUTION_VERIFIER_ADDRESS=${contracts.ContributionVerifier}`,
    `NEXT_PUBLIC_MEMBERSHIP_REGISTRY_ADDRESS=${contracts.MembershipRegistry}`,
    `NEXT_PUBLIC_REPUTATION_TOKEN_ADDRESS=${contracts.ReputationToken}`,
    `NEXT_PUBLIC_REPUTATION_DELEGATION_ADDRESS=${contracts.ReputationDelegation}`,
    `NEXT_PUBLIC_REPUTATION_GOVERNOR_ADDRESS=${contracts.ReputationGovernor}`,
    `NEXT_PUBLIC_DISPUTE_MANAGER_ADDRESS=${contracts.DisputeManager}`,
    `NEXT_PUBLIC_DAO_TREASURY_ADDRESS=${contracts.DAOTreasury}`,
    `NEXT_PUBLIC_PROJECT_PROOF_TREE_ADDRESS=${projectProofTree.address}`,
    `NEXT_PUBLIC_GOOGLE_CLIENT_ID=${process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "428280593243-a4gq2vn4ms9l54jh36o8qekveei6dpj7.apps.googleusercontent.com"}`,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(repoRoot, "frontend", ".env.local"), frontendEnv);

  // 3. Wire backend/.env
  const backendEnv = [
    `DATABASE_URL=${process.env.DATABASE_URL || "postgres://postgres@localhost:5432/reputation_dao"}`,
    `RPC_URL=${rpcUrl}`,
    `EAS_CONTRACT_ADDRESS=${easAddress}`,
    `MEMBERSHIP_REGISTRY_ADDRESS=${contracts.MembershipRegistry}`,
    `CONTRIBUTION_REGISTRY_ADDRESS=${contracts.ContributionRegistry}`,
    `REPUTATION_TOKEN_ADDRESS=${contracts.ReputationToken}`,
    `REPUTATION_GOVERNOR_ADDRESS=${contracts.ReputationGovernor}`,
    `ADMIN_WALLETS=${process.env.ADMIN_WALLETS || admin}`,
    `GOOGLE_CLIENT_ID=${process.env.GOOGLE_CLIENT_ID || "428280593243-a4gq2vn4ms9l54jh36o8qekveei6dpj7.apps.googleusercontent.com"}`,
    `PORT=${process.env.PORT || "8080"}`,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(repoRoot, "backend", ".env"), backendEnv);

  console.log("Deployed contracts:", contracts);
  console.log("Updated deployments.json, frontend/.env.local, and backend/.env");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
