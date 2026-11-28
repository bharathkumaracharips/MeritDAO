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
    pub role: String,
    pub github_username: Option<String>,
    pub github_id: Option<i64>,
    pub github_avatar_url: Option<String>,
    pub social_provider: Option<String>,
    pub social_id: Option<String>,
    pub social_handle: Option<String>,
    pub avatar_url: Option<String>,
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
pub struct Project {
    pub id: Uuid,
    pub slug: String,
    pub name: String,
    pub description: String,
    pub repo_url: String,
    pub lead_address: String,
    pub creator_address: String,
    pub status: String,
    pub min_bounty_eth: String,
    pub max_bounty_eth: String,
    pub admin_reviewed_by: Option<String>,
    pub rejection_reason: Option<String>,
    pub deletion_reason: Option<String>,
    pub deletion_requested_at: Option<DateTime<Utc>>,
    pub proof_tree_root_hash: Option<String>,
    pub onchain_tree_tx: Option<String>,
    pub category_id: String,
    pub base_reward: String,
    pub max_reward_cap: String,
    pub min_quality_bps: i32,
    pub max_quality_bps: i32,
    pub min_impact_bps: i32,
    pub max_impact_bps: i32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct ProjectFeature {
    pub id: Uuid,
    pub project_id: Uuid,
    pub title: String,
    pub requirements: String,
    pub difficulty: String,
    pub bounty_amount: String,
    pub auto_reputation: String,
    pub slash_penalty: String,
    pub deadline_days: i32,
    pub status: String,
    pub assigned_address: Option<String>,
    pub assigned_at: Option<DateTime<Utc>>,
    pub due_at: Option<DateTime<Utc>>,
    pub pr_url: Option<String>,
    pub pr_commit_sha: Option<String>,
    pub admin_pr_verified: bool,
    pub admin_verified_by: Option<String>,
    pub admin_verified_at: Option<DateTime<Utc>>,
    pub onchain_proof_tx: Option<String>,
    pub owner_challenge_reason: Option<String>,
    pub challenged_at: Option<DateTime<Utc>>,
    pub cooldown_hours: i32,
    pub cooldown_ends_at: Option<DateTime<Utc>>,
    pub owner_approved_release: bool,
    pub builder_approved_release: bool,
    pub escrow_funded: bool,
    pub escrow_tx_hash: Option<String>,
    pub settlement_tx_hash: Option<String>,
    pub completed_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct FeatureApplication {
    pub id: Uuid,
    pub feature_id: Uuid,
    pub applicant_address: String,
    pub applicant_rep_snapshot: String,
    pub applicant_social_handle: Option<String>,
    pub pitch: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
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
    pub project_id: Option<Uuid>,
    pub rejection_reason: Option<String>,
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
