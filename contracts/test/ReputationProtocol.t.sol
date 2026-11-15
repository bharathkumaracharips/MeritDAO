// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {MembershipRegistry} from "../src/core/MembershipRegistry.sol";
import {ContributionRegistry} from "../src/core/ContributionRegistry.sol";
import {ContributionVerifier} from "../src/core/ContributionVerifier.sol";
import {ReputationToken} from "../src/core/ReputationToken.sol";
import {ReputationDecayManager} from "../src/core/ReputationDecayManager.sol";
import {ReputationDelegation} from "../src/core/ReputationDelegation.sol";
import {DisputeManager} from "../src/core/DisputeManager.sol";
import {DAOTreasury} from "../src/treasury/DAOTreasury.sol";
import {ProtocolTypes} from "../src/libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../src/libraries/ProtocolErrors.sol";
import {FixedPointMath} from "../src/libraries/FixedPointMath.sol";
import {MockEAS} from "./mocks/MockEAS.sol";

/**
 * @title ReputationProtocolTestSuite
 * @notice Self-contained verification suite checking all critical protocol invariants and mechanisms.
 */
contract ReputationProtocolTestSuite {
    MembershipRegistry internal membership;
    ContributionRegistry internal contributionRegistry;
    ContributionVerifier internal verifier;
    ReputationToken internal reputation;
    ReputationDecayManager internal decayManager;
    ReputationDelegation internal delegation;
    DisputeManager internal disputeManager;
    DAOTreasury internal treasury;
    MockEAS internal mockEas;

    address internal admin = address(this);
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);
    address internal charlie = address(0xCAFE);

    bytes32 internal constant CAT_DEV = keccak256("CAT_DEV");

    event Log(string message);

    function setUp() public {
        membership = new MembershipRegistry(admin);
        reputation = new ReputationToken(admin);
        contributionRegistry = new ContributionRegistry(admin, address(membership));
        mockEas = new MockEAS();

        verifier = new ContributionVerifier(
            admin,
            address(contributionRegistry),
            address(reputation),
            address(mockEas),
            bytes32(0)
        );

        decayManager = new ReputationDecayManager(admin, address(reputation));
        delegation = new ReputationDelegation(admin, address(reputation));
        disputeManager = new DisputeManager(admin, address(contributionRegistry), address(reputation));
        treasury = new DAOTreasury(admin);

        // Grant system roles
        reputation.grantRole(ProtocolTypes.ENGINE_ROLE, address(verifier));
        reputation.grantRole(ProtocolTypes.DECAY_MANAGER_ROLE, address(decayManager));
        reputation.grantRole(ProtocolTypes.DISPUTE_MANAGER_ROLE, address(disputeManager));
        contributionRegistry.grantRole(ProtocolTypes.REVIEWER_ROLE, address(verifier));
        contributionRegistry.grantRole(ProtocolTypes.REVIEWER_ROLE, address(disputeManager));

        // Configure Category DEV: 500 WAD base, min 0.5x, max 2.0x, max cap 3,000 WAD
        contributionRegistry.registerCategory(
            CAT_DEV,
            "Core Development",
            500e18,
            5_000,
            20_000,
            5_000,
            30_000,
            3000e18
        );
    }

    // -------------------------------------------------------------
    // Test 1: Invariant - Soulbound Non-Transferability
    // -------------------------------------------------------------
    function test_SoulboundNonTransferable() public {
        reputation.grantRole(ProtocolTypes.ENGINE_ROLE, admin);
        reputation.mint(alice, 1000e18, bytes32("contrib-1"));

        require(reputation.balanceOf(alice) == 1000e18, "Balance mismatch");

        // Attempt transfer - must revert
        try reputation.transfer(bob, 100e18) returns (bool) {
            revert("FAIL: Transfer should have reverted");
        } catch {}

        try reputation.approve(bob, 100e18) returns (bool) {
            revert("FAIL: Approve should have reverted");
        } catch {}
    }

    // -------------------------------------------------------------
    // Test 2: Invariant - Supply Conservation
    // -------------------------------------------------------------
    function test_SupplyConservation() public {
        reputation.grantRole(ProtocolTypes.ENGINE_ROLE, admin);
        reputation.mint(alice, 500e18, bytes32("contrib-1"));
        reputation.mint(bob, 700e18, bytes32("contrib-2"));

        require(
            reputation.totalSupply() == reputation.balanceOf(alice) + reputation.balanceOf(bob),
            "FAIL: Total supply does not match sum of balances"
        );
    }

    // -------------------------------------------------------------
    // Test 3: Membership Nullifier Uniqueness (Sybil Resistance)
    // -------------------------------------------------------------
    function test_MemberNullifierUniqueness() public {
        bytes32 nullifier = keccak256("unique-person-alice");
        membership.registerMember(nullifier, "ipfs://alice-profile");

        require(membership.isMemberActive(admin), "Member should be active");

        // Attempt to register again with same nullifier - must revert
        try membership.registerMember(nullifier, "ipfs://fake-alice") {
            revert("FAIL: Duplicate nullifier should revert");
        } catch {}
    }

    // -------------------------------------------------------------
    // Test 4: Fixed Point Math & Lazy Decay Calculations
    // -------------------------------------------------------------
    function test_LazyDecayCalculation() public {
        uint256 initialRep = 1000e18;
        uint256 decayRateBps = 200; // 2% per epoch
        uint256 oneEpoch = 1;

        uint256 decayedBalance = FixedPointMath.calculateDecay(initialRep, decayRateBps, oneEpoch);
        // 1000 * 0.98 = 980
        require(decayedBalance == 980e18, "Decay math mismatch");

        // 2 epochs: 980 * 0.98 = 960.4
        uint256 twoEpochsDecay = FixedPointMath.calculateDecay(initialRep, decayRateBps, 2);
        require(twoEpochsDecay == 960.4e18, "2 epoch decay mismatch");
    }

    // -------------------------------------------------------------
    // Test 5: Duplicate Evidence Prevention
    // -------------------------------------------------------------
    function test_DuplicateEvidencePrevention() public {
        bytes32 nullifier = keccak256("contributor-bob");
        membership.registerMember(nullifier, "ipfs://bob-profile");

        bytes32 evidenceHash = keccak256("pr-123-evidence");
        contributionRegistry.submitContribution(CAT_DEV, evidenceHash, "ipfs://pr-123-metadata");

        // Re-submitting identical evidence must revert
        try contributionRegistry.submitContribution(CAT_DEV, evidenceHash, "ipfs://pr-123-metadata-dupe") {
            revert("FAIL: Duplicate evidence must revert");
        } catch {}
    }

    function runAllTests() external {
        setUp();
        test_SoulboundNonTransferable();
        test_SupplyConservation();
        test_MemberNullifierUniqueness();
        test_LazyDecayCalculation();
        test_DuplicateEvidencePrevention();
        emit Log("ALL TESTS PASSED SUCCESSFULLY");
    }
}
