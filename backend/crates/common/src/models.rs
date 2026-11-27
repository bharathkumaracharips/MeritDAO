use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, sqlx::Type)]
#[sqlx(type_name = "membership_status", rename_all = "snake_case")]
pub enum MembershipStatus {
    NonMember,
    Pending,
    Active,
    Suspended,
    Revoked,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Member {
    pub id: Uuid,
    pub wallet_address: String,
    pub identity_nullifier: Option<String>,
    pub status: MembershipStatus,
    pub raw_reputation: String,
    pub decayed_reputation: String,
    pub delegated_to: Option<String>,
    pub registered_at: DateTime<Utc>,
    pub last_active_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, sqlx::Type)]
#[sqlx(type_name = "contribution_status", rename_all = "snake_case")]
pub enum ContributionStatus {
    Submitted,
    UnderReview,
    Approved,
    Challenged,
    Finalized,
    Rejected,
    Slashed,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Contribution {
    pub id: Uuid,
    pub onchain_id: String,
    pub contributor_address: String,
    pub category_id: String,
    pub evidence_hash: String,
    pub ipfs_metadata_uri: String,
    pub status: ContributionStatus,
    pub quality_multiplier_bps: i32,
    pub impact_multiplier_bps: i32,
    pub calculated_reputation: String,
    pub eas_attestation_uid: Option<String>,
    pub submitted_at: DateTime<Utc>,
    pub finalized_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct ReputationLog {
    pub id: Uuid,
    pub wallet_address: String,
    pub amount_delta: String,
    pub is_mint: bool,
    pub reason: String,
    pub block_number: i64,
    pub transaction_hash: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct GovernanceProposal {
    pub id: Uuid,
    pub onchain_proposal_id: String,
    pub proposer: String,
    pub title: String,
    pub description_ipfs_cid: String,
    pub for_votes: String,
    pub against_votes: String,
    pub abstain_votes: String,
    pub status: String,
    pub start_block: i64,
    pub end_block: i64,
    pub eta_timelock: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct DisputeRecord {
    pub id: Uuid,
    pub onchain_dispute_id: String,
    pub contribution_onchain_id: String,
    pub challenger: String,
    pub reason: String,
    pub stake_amount: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub resolved_at: Option<DateTime<Utc>>,
}
