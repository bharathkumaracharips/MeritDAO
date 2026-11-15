// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title ProtocolErrors
 * @notice Centralized custom errors for gas-efficient reverts across the protocol.
 */
library ProtocolErrors {
    // Membership Errors
    error MemberAlreadyExists(address member);
    error MemberDoesNotExist(address member);
    error MemberNotActive(address member);
    error MemberSuspended(address member);
    error MemberRevoked(address member);
    error IdentityAlreadyRegistered(bytes32 identityNullifier);
    error InvalidIdentityNullifier();

    // Contribution Errors
    error CategoryInactive(bytes32 categoryId);
    error DuplicateEvidence(bytes32 evidenceHash);
    error ContributionNotFound(bytes32 contributionId);
    error InvalidContributionStatus(bytes32 contributionId);
    error SubmissionCooldownActive(address contributor, uint256 availableAt);
    error InvalidQualityMultiplier(uint256 value, uint256 min, uint256 max);
    error InvalidImpactMultiplier(uint256 value, uint256 min, uint256 max);
    error ChallengeWindowNotPassed(uint256 challengeClosesAt);
    error ChallengeWindowAlreadyPassed(uint256 challengeClosesAt);

    // Reputation Errors
    error SoulboundNonTransferable();
    error InsufficientReputationBalance(address account, uint256 required, uint256 actual);
    error UnauthorizedIssuance(address caller);
    error UnauthorizedRevocation(address caller);
    error ReputationCapExceeded(uint256 requested, uint256 cap);
    error NegativeBalanceDisallowed();

    // Delegation Errors
    error InvalidDelegate(address delegatee);
    error CannotDelegateToSelf();
    error RedelegationNotAllowed(address delegatee);
    error DelegationExpired(uint256 expiresAt);

    // Governance & Timelock Errors
    error ProposalThresholdNotMet(uint256 currentRep, uint256 requiredThreshold);
    error VotingPeriodActive();
    error VotingPeriodEnded();
    error AlreadyVoted(address voter);
    error TimelockDelayNotMet(uint256 eta);
    error UnauthorizedExecution(address executor);

    // Dispute Errors
    error DisputeAlreadyActive(bytes32 disputeId);
    error InsufficientDisputeStake(uint256 sent, uint256 required);
    error DisputeNotActive(bytes32 disputeId);
    error ArbitratorConflictOfInterest(address reviewer);
    error DisputeVotingDeadlinePassed();

    // Access Control & Generic Errors
    error ZeroAddressNotAllowed();
    error ArrayLengthMismatch();
    error ContractPaused();
}
