import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { keccak256, parseEther, toHex } from "viem";

describe("ProjectProofTree & Automated On-Chain Settlements", async () => {
  it("builds a project proof tree, locks PR commit proofs, and auto-settles on cancellation", async () => {
    const { viem } = await network.connect();
    const [adminClient, ownerClient, builder1Client, builder2Client] =
      await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();

    const admin = adminClient.account.address;
    const owner = ownerClient.account.address;
    const builder1 = builder1Client.account.address;
    const builder2 = builder2Client.account.address;

    const proofTree = await viem.deployContract("ProjectProofTree", [admin]);
    const treasury = await viem.deployContract("DAOTreasury", [admin]);

    const SETTLER_ROLE = keccak256(toHex("SETTLER_ROLE"));
    await treasury.write.setProofTree([proofTree.address]);
    await proofTree.write.grantRole([SETTLER_ROLE, treasury.address]);

    const projectId = keccak256(toHex("project-grantflow"));
    const featVerified = keccak256(toHex("feat-1-verified"));
    const featMidWork = keccak256(toHex("feat-2-midwork"));
    const featUnassigned = keccak256(toHex("feat-3-open"));

    // Register Project Root with 3 Feature Leaves
    await proofTree.write.registerProjectRoot([
      projectId,
      owner,
      [featVerified, featMidWork, featUnassigned],
    ]);
    await proofTree.write.approveProjectRoot([projectId]);

    // Fund all 3 features in DAOTreasury
    const ownerTreasury = await viem.getContractAt("DAOTreasury", treasury.address, {
      client: { wallet: ownerClient },
    });
    await ownerTreasury.write.fundFeatureBounty([featVerified], {
      value: parseEther("1.0"),
    });
    await ownerTreasury.write.fundFeatureBounty([featMidWork], {
      value: parseEther("0.4"),
    });
    await ownerTreasury.write.fundFeatureBounty([featUnassigned], {
      value: parseEther("0.2"),
    });

    // Assign workers on-chain
    await proofTree.write.assignWorker([featVerified, builder1]);
    await proofTree.write.assignWorker([featMidWork, builder2]);

    // Admin verifies PR for featVerified and locks commit SHA + URL hash
    const commitSha = "a1b2c3d4e5f678901234567890abcdef12345678";
    const prUrlHash = keccak256(toHex("https://github.com/org/repo/pull/42"));
    await proofTree.write.verifyAndLockPRProof([
      featVerified,
      builder1,
      commitSha,
      prUrlHash,
    ]);

    const tree = await proofTree.read.getProjectTree([projectId]);
    assert.equal(tree[0].toLowerCase(), owner.toLowerCase());
    assert.equal(tree[2], true); // approved
    assert.equal(tree[5].length, 3); // 3 feature leaves

    const [fids, workers] = await proofTree.read.getProjectWorkers([projectId]);
    assert.equal(fids.length, 3);
    assert.equal(workers[0].toLowerCase(), builder1.toLowerCase());
    assert.equal(workers[1].toLowerCase(), builder2.toLowerCase());

    const b1Before = await publicClient.getBalance({ address: builder1 });
    const b2Before = await publicClient.getBalance({ address: builder2 });

    // Owner cancels project -> Admin triggers automated deterministic settlement
    await treasury.write.autoSettleCancelledFeatures([
      [featVerified, featMidWork, featUnassigned],
    ]);

    const b1After = await publicClient.getBalance({ address: builder1 });
    const b2After = await publicClient.getBalance({ address: builder2 });

    // Rule A: Verified PR gets 100% (1.0 ETH)
    assert.equal(b1After - b1Before, parseEther("1.0"));
    // Rule B: Mid-work assigned gets 25% kill-fee (0.1 ETH of 0.4 ETH)
    assert.equal(b2After - b2Before, parseEther("0.1"));
    // Treasury is empty after settling/refunding all 3 features
    assert.equal(await publicClient.getBalance({ address: treasury.address }), 0n);
  });

  it("executes deterministic on-chain dispute rulings (Split50_50)", async () => {
    const { viem } = await network.connect();
    const [adminClient, ownerClient, builderClient] = await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();

    const treasury = await viem.deployContract("DAOTreasury", [
      adminClient.account.address,
    ]);
    const ownerTreasury = await viem.getContractAt("DAOTreasury", treasury.address, {
      client: { wallet: ownerClient },
    });

    const featureId = keccak256(toHex("feat-dispute-split"));
    await ownerTreasury.write.fundFeatureBounty([featureId], {
      value: parseEther("0.6"),
    });

    const bBefore = await publicClient.getBalance({
      address: builderClient.account.address,
    });

    // FeatureRuling.Split50_50 = 2
    await treasury.write.settleFeatureDispute([
      featureId,
      builderClient.account.address,
      2,
    ]);

    const bAfter = await publicClient.getBalance({
      address: builderClient.account.address,
    });
    assert.equal(bAfter - bBefore, parseEther("0.3"));
    assert.equal(await publicClient.getBalance({ address: treasury.address }), 0n);
  });
});
