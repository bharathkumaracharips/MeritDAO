import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { keccak256, parseEther, toHex } from "viem";

describe("DAOTreasury Escrow, Cooldown & Mutual Release", async () => {
  it("enforces cooldown unless both owner and builder agree to instant release", async () => {
    const { viem } = await network.connect();
    const [adminClient, ownerClient, builderClient] = await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();

    const treasury = await viem.deployContract("DAOTreasury", [
      adminClient.account.address,
    ]);

    const featureId = keccak256(toHex("feature-cooldown-test"));
    const bounty = parseEther("0.5");

    const ownerTreasury = await viem.getContractAt("DAOTreasury", treasury.address, {
      client: { wallet: ownerClient },
    });
    const builderTreasury = await viem.getContractAt("DAOTreasury", treasury.address, {
      client: { wallet: builderClient },
    });

    await ownerTreasury.write.fundFeatureBounty([featureId], { value: bounty });
    assert.equal(await publicClient.getBalance({ address: treasury.address }), bounty);

    // Start 48h cooldown
    await ownerTreasury.write.startFeatureCooldown([
      featureId,
      builderClient.account.address,
      BigInt(48 * 3600),
    ]);

    // Owner alone cannot settle during cooldown
    await assert.rejects(
      ownerTreasury.write.settleFeatureBounty([featureId, builderClient.account.address]),
      /Cooldown active/
    );

    // Owner agrees, still blocked until builder also agrees
    await ownerTreasury.write.agreeInstantRelease([featureId]);
    await assert.rejects(
      ownerTreasury.write.settleFeatureBounty([featureId, builderClient.account.address]),
      /Cooldown active/
    );

    // Builder agrees -> instant release succeeds!
    const beforeBal = await publicClient.getBalance({
      address: builderClient.account.address,
    });
    await builderTreasury.write.agreeInstantRelease([featureId]);
    await ownerTreasury.write.settleFeatureBounty([
      featureId,
      builderClient.account.address,
    ]);
    const afterBal = await publicClient.getBalance({
      address: builderClient.account.address,
    });

    assert.ok(afterBal > beforeBal);
    assert.equal(await publicClient.getBalance({ address: treasury.address }), 0n);
  });

  it("allows owner refund on cancellation and blocks double settlement", async () => {
    const { viem } = await network.connect();
    const [adminClient, ownerClient, outsiderClient] = await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();

    const treasury = await viem.deployContract("DAOTreasury", [
      adminClient.account.address,
    ]);

    const featureId = keccak256(toHex("feature-refund-test"));
    const bounty = parseEther("0.25");

    const ownerTreasury = await viem.getContractAt("DAOTreasury", treasury.address, {
      client: { wallet: ownerClient },
    });
    const outsiderTreasury = await viem.getContractAt("DAOTreasury", treasury.address, {
      client: { wallet: outsiderClient },
    });

    await ownerTreasury.write.fundFeatureBounty([featureId], { value: bounty });

    // Unauthorized caller cannot refund
    await assert.rejects(
      outsiderTreasury.write.refundFeatureBounty([featureId]),
      /Unauthorized/
    );

    // Owner refunds cleanly
    await ownerTreasury.write.refundFeatureBounty([featureId]);
    assert.equal(await publicClient.getBalance({ address: treasury.address }), 0n);

    // Double refund reverts
    await assert.rejects(
      ownerTreasury.write.refundFeatureBounty([featureId]),
      /Escrow not active/
    );
  });
});
