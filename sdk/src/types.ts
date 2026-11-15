import { Address, Hash } from 'viem';

export enum MembershipStatus {
  NonMember = 0,
  Pending = 1,
  Active = 2,
  Suspended = 3,
  Revoked = 4
}

export enum ContributionStatus {
  None = 0,
  Submitted = 1,
  UnderReview = 2,
  Approved = 3,
  Challenged = 4,
  Finalized = 5,
  Rejected = 6,
  Slashed = 7
}

export interface MemberRecord {
  walletAddress: Address;
  identityNullifier: Hash;
  status: MembershipStatus;
  registeredAt: bigint;
  lastActiveAt: bigint;
  metadataURI: string;
}

export interface ContributionRecord {
  id: Hash;
  contributor: Address;
  categoryId: Hash;
  evidenceHash: Hash;
  metadataURI: string;
  status: ContributionStatus;
  submittedAt: bigint;
  reviewTimestamp: bigint;
  primaryReviewer: Address;
  qualityMultiplierBps: bigint;
  impactMultiplierBps: bigint;
  calculatedReputation: bigint;
  easAttestationUID: Hash;
}

export interface ProtocolDeploymentConfig {
  membershipRegistry: Address;
  contributionRegistry: Address;
  contributionVerifier: Address;
  reputationToken: Address;
  reputationEngine: Address;
  reputationDecayManager: Address;
  reputationDelegation: Address;
  reputationGovernor: Address;
  governanceTimelock: Address;
  disputeManager: Address;
  daoTreasury: Address;
}
