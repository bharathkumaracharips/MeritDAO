// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title ProtocolTypes
 * @notice Canonical structs, enums, constants, and roles for the Reputation-Based Governance Protocol.
 */
library ProtocolTypes {
    // -------------------------------------------------------------
    // Constants
    // -------------------------------------------------------------
    uint256 public constant WAD = 1e18;
    uint256 public constant BPS_DIVISOR = 10_000;
    uint256 public constant EPOCH_DURATION = 30 days;
    uint256 public constant MIN_CHALLENGE_WINDOW = 2 days;
    uint256 public constant MAX_VOTING_CAP_BPS = 500; // Max 5% of total voting power per single account

    // -------------------------------------------------------------
    // Access Control Roles (bytes32 identifiers)
    // -------------------------------------------------------------
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant REVIEWER_ROLE = keccak256("REVIEWER_ROLE");
    bytes32 public constant ARBITRATOR_ROLE = keccak256("ARBITRATOR_ROLE");
    bytes32 public constant ENGINE_ROLE = keccak256("ENGINE_ROLE");
    bytes32 public constant DECAY_MANAGER_ROLE = keccak256("DECAY_MANAGER_ROLE");
    bytes32 public constant DISPUTE_MANAGER_ROLE = keccak256("DISPUTE_MANAGER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // -------------------------------------------------------------
    // Enums
    // -------------------------------------------------------------
    enum MembershipStatus {
        NonMember,
        Pending,
        Active,
        Suspended,
        Revoked
    }

    enum ContributionStatus {
        None,
        Submitted,
        UnderReview,
        Approved,
        Challenged,
        Finalized,
        Rejected,
        Slashed
    }

    enum DisputeStatus {
        None,
        Active,
        Upheld,     // Fraud confirmed, contributor slashed
        Dismissed,  // Challenge invalid, contributor cleared
        Expired
    }

    enum VoteType {
        Against,
        For,
        Abstain
    }

    // -------------------------------------------------------------
    // Storage Structures
    // -------------------------------------------------------------
    struct Member {
        address walletAddress;
        bytes32 identityNullifier;
        MembershipStatus status;
        uint256 registeredAt;
        uint256 lastActiveAt;
        string metadataURI;
    }

    struct ContributionCategory {
        bytes32 id;
        string name;
        uint256 baseReward;       // Scaled by 1e18
        uint256 minQualityBps;    // Minimum quality multiplier in bps (e.g. 5,000 = 0.5x)
        uint256 maxQualityBps;    // Maximum quality multiplier in bps (e.g. 20,000 = 2.0x)
        uint256 minImpactBps;     // Minimum impact multiplier in bps (e.g. 5,000 = 0.5x)
        uint256 maxImpactBps;     // Maximum impact multiplier in bps (e.g. 30,000 = 3.0x)
        uint256 maxRewardCap;     // Maximum single contribution reward (scaled by 1e18)
        bool isActive;
    }

    struct Contribution {
        bytes32 id;
        address contributor;
        bytes32 categoryId;
        bytes32 evidenceHash;
        string metadataURI;
        ContributionStatus status;
        uint256 submittedAt;
        uint256 reviewTimestamp;
        address primaryReviewer;
        uint256 qualityMultiplierBps;
        uint256 impactMultiplierBps;
        uint256 calculatedReputation;
        bytes32 easAttestationUID;
    }

    struct ReputationCheckpoint {
        uint48 fromBlock;
        uint48 timestamp;
        uint160 rawValue;
        uint160 decayedValue;
    }

    struct DelegationRecord {
        address delegatee;
        uint48 assignedAt;
        uint48 expiresAt;
    }

    struct Dispute {
        bytes32 disputeId;
        bytes32 contributionId;
        address challenger;
        uint256 stakeAmount;
        bytes32 evidenceHash;
        string metadataURI;
        DisputeStatus status;
        uint256 createdAt;
        uint256 votingDeadline;
        uint256 votesUpheld;
        uint256 votesDismissed;
    }

    struct VoteReceipt {
        bool hasVoted;
        VoteType support;
        uint256 votes;
    }
}
