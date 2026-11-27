import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { keccak256, parseEther, toHex, zeroAddress, zeroHash } from "viem";

describe("MeritDAO Hardhat Integration", async () => {
  it("deploys core contracts, wires roles, and allows member contribution submission", async () => {
    const { viem } = await network.connect();
    const [adminClient, memberClient] = await viem.getWalletClients();
    const admin = adminClient.account.address;

    const membership = await viem.deployContract("MembershipRegistry", [admin]);
    const reputation = await viem.deployContract("ReputationToken", [admin]);
    const contributionRegistry = await viem.deployContract("ContributionRegistry", [
      admin,
      membership.address,
    ]);
    const verifier = await viem.deployContract("ContributionVerifier", [
      admin,
      contributionRegistry.address,
      reputation.address,
      zeroAddress,
      zeroHash,
    ]);

    const ENGINE_ROLE = keccak256(toHex("ENGINE_ROLE"));
    const REVIEWER_ROLE = keccak256(toHex("REVIEWER_ROLE"));

    await reputation.write.grantRole([ENGINE_ROLE, verifier.address]);
    await contributionRegistry.write.grantRole([REVIEWER_ROLE, verifier.address]);

    const catDev = keccak256(toHex("CAT_DEV"));
    await contributionRegistry.write.registerCategory([
      catDev,
      "Core Development",
      parseEther("500"),
      5000n,
      20000n,
      5000n,
      30000n,
      parseEther("3000"),
    ]);

    const memberAsRegistry = await viem.getContractAt("MembershipRegistry", membership.address, {
      client: { wallet: memberClient },
    });
    await memberAsRegistry.write.registerMember([
      keccak256(toHex("member-nullifier-1")),
      "ipfs://member-profile",
    ]);

    const isActive = await membership.read.isMemberActive([memberClient.account.address]);
    assert.equal(isActive, true);

    const memberAsContrib = await viem.getContractAt(
      "ContributionRegistry",
      contributionRegistry.address,
      { client: { wallet: memberClient } }
    );

    const evidenceHash = keccak256(toHex("https://github.com/meritdao/pr/1"));
    await memberAsContrib.write.submitContribution([
      catDev,
      evidenceHash,
      "ipfs://contribution-metadata",
    ]);

    const category = await contributionRegistry.read.getCategory([catDev]);
    assert.equal(category.name, "Core Development");
    assert.equal(category.isActive, true);
  });
});
