// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ProtocolTypes} from "./ProtocolTypes.sol";

/**
 * @title ProtocolEvents
 * @notice Centralized definitions of all events indexed by the off-chain Rust indexer.
 */
interface ProtocolEvents {
    // Membership Events
    event MemberRegistered(address indexed member, bytes32 indexed identityNullifier, string metadataURI);
    event MemberStatusChanged(address indexed member, ProtocolTypes.MembershipStatus previousStatus, ProtocolTypes.MembershipStatus newStatus);
    event MemberRecoveryInitiated(address indexed oldAddress, address indexed newAddress, uint256 timelockEnd);
    event MemberRecoveryCompleted(address indexed oldAddress, address indexed newAddress);

    // Contribution Events
    event ContributionSubmitted(bytes32 indexed contributionId, address indexed contributor, bytes32 indexed categoryId, bytes32 evidenceHash, string metadataURI);
    event ContributionUnderReview(bytes32 indexed contributionId, address indexed reviewer);
    event ContributionApproved(bytes32 indexed contributionId, address indexed reviewer, uint256 qualityBps, uint256 impactBps, uint256 calculatedReputation, bytes32 easAttestationUID);
    event ContributionFinalized(bytes32 indexed contributionId, address indexed contributor, uint256 reputationMinted);
    event ContributionRejected(bytes32 indexed contributionId, address indexed reviewer, string reason);
    event ContributionChallenged(bytes32 indexed contributionId, bytes32 indexed disputeId, address indexed challenger);

    // Reputation Events
    event ReputationMinted(address indexed member, uint256 amount, bytes32 indexed contributionId);
    event ReputationBurned(address indexed member, uint256 amount, string reason);
    event ReputationDecayed(address indexed member, uint256 previousBalance, uint256 newBalance, uint256 epochsElapsed);
    event ReputationRevoked(address indexed member, uint256 amountBurned, string reason, bytes evidenceRef);

    // Delegation Events
    event DelegateChanged(address indexed delegator, address indexed fromDelegate, address indexed toDelegate);
    event DelegateVotesChanged(address indexed delegate, uint256 previousBalance, uint256 newBalance);

    // Governance & Timelock Events
    event ProposalCreated(uint256 indexed proposalId, address indexed proposer, address[] targets, uint256[] values, string[] signatures, bytes[] calldatas, uint256 startBlock, uint256 endBlock, string description);
    event VoteCast(address indexed voter, uint256 indexed proposalId, uint8 support, uint256 weight, string reason);
    event ProposalQueued(uint256 indexed proposalId, uint256 eta);
    event ProposalExecuted(uint256 indexed proposalId);
    event ProposalCancelled(uint256 indexed proposalId);

    // Dispute Events
    event DisputeCreated(bytes32 indexed disputeId, bytes32 indexed contributionId, address indexed challenger, uint256 stakeAmount);
    event DisputeVoted(bytes32 indexed disputeId, address indexed arbitrator, bool uphold);
    event DisputeResolved(bytes32 indexed disputeId, ProtocolTypes.DisputeStatus status, uint256 votesUpheld, uint256 votesDismissed);

    // Treasury Events
    event TreasuryDeposit(address indexed token, address indexed sender, uint256 amount);
    event TreasuryDisbursement(address indexed token, address indexed recipient, uint256 amount, uint256 indexed proposalId);
}
