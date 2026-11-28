use reputation_common::{
    Contribution, FeatureApplication, Member, Project, ProjectFeature, ReputationLog,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub timestamp: chrono::DateTime<chrono::Utc>,
}

#[derive(Serialize)]
pub struct NonceResponse {
    pub nonce: String,
    pub message: String,
}

#[derive(Deserialize)]
pub struct VerifySignaturePayload {
    pub address: String,
    pub signature: String,
    pub message: String,
}

#[derive(Clone, Serialize)]
pub struct AuthSessionResponse {
    pub token: String,
    pub address: String,
    pub role: String,
    pub is_active_member: bool,
    pub social_provider: Option<String>,
    pub social_handle: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Deserialize)]
pub struct SocialLoginPayload {
    pub provider: String, // "google" | "github"
    #[serde(default)]
    pub handle: String,
    pub credential: Option<String>,
}

#[derive(Deserialize)]
pub struct GoogleTokenInfo {
    pub sub: String,
    pub email: String,
    pub aud: String,
    #[serde(default)]
    pub email_verified: String,
    pub picture: Option<String>,
}

#[derive(Deserialize)]
pub struct BindWalletPayload {
    pub address: String,
    pub signature: String,
    pub message: String,
}

#[derive(Deserialize)]
pub struct RecoverWalletPayload {
    pub new_address: String,
    pub signature: String,
    pub message: String,
}

#[derive(Deserialize)]
pub struct UpdateRolePayload {
    pub role: String,
}

#[derive(Deserialize)]
pub struct LinkGithubPayload {
    pub address: String,
    pub github_username: String,
    pub signature: String,
    pub message: String,
}

#[derive(Deserialize)]
pub struct GithubUserApi {
    pub id: i64,
    pub login: String,
    pub avatar_url: String,
}

#[derive(Deserialize)]
pub struct GithubPullUser {
    pub login: String,
}

#[derive(Deserialize)]
pub struct GithubPullApi {
    pub number: i64,
    pub title: String,
    pub html_url: String,
    pub state: String,
    pub user: GithubPullUser,
    pub created_at: String,
}

#[derive(Serialize)]
pub struct ProjectPullResponse {
    pub number: i64,
    pub title: String,
    pub html_url: String,
    pub state: String,
    pub author_login: String,
    pub created_at: String,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct WalletRecoveryLog {
    pub id: Uuid,
    pub old_wallet: String,
    pub new_wallet: String,
    pub recovered_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Serialize)]
pub struct MemberFullProfileResponse {
    pub member: Member,
    pub created_projects: Vec<Project>,
    pub assigned_features: Vec<ProjectFeature>,
    pub applications: Vec<FeatureApplication>,
    pub contributions: Vec<Contribution>,
    pub reputation_logs: Vec<ReputationLog>,
    pub recovery_logs: Vec<WalletRecoveryLog>,
}

#[derive(Deserialize)]
pub struct Pagination {
    pub page: Option<i64>,
    pub limit: Option<i64>,
}

#[derive(Deserialize)]
pub struct CreateProjectPayload {
    pub id: Option<Uuid>,
    pub slug: String,
    pub name: String,
    pub description: String,
    pub repo_url: Option<String>,
    pub lead_address: Option<String>,
    pub creator_address: Option<String>,
    pub min_bounty_eth: Option<String>,
    pub max_bounty_eth: Option<String>,
    pub proof_tree_root_hash: Option<String>,
    pub onchain_tree_tx: Option<String>,
    pub category_id: Option<String>,
    pub base_reward: Option<String>,
    pub max_reward_cap: Option<String>,
    pub min_quality_bps: Option<i32>,
    pub max_quality_bps: Option<i32>,
    pub min_impact_bps: Option<i32>,
    pub max_impact_bps: Option<i32>,
}

#[derive(Deserialize)]
pub struct ModerateProjectPayload {
    pub action: String, // "approve" | "reject"
    pub rejection_reason: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateProjectStatusPayload {
    pub status: String,
}

#[derive(Deserialize)]
pub struct RequestProjectDeletionPayload {
    pub reason: String,
}

#[derive(Deserialize)]
pub struct ResolveProjectDeletionPayload {
    pub action: String, // "approve_archive" | "reject_request"
}

#[derive(Deserialize)]
pub struct CreateFeaturePayload {
    pub id: Option<Uuid>,
    pub title: String,
    pub requirements: String,
    pub difficulty: String, // "easy" | "medium" | "hard" | "critical"
    pub bounty_amount: String,
    pub deadline_days: i32,
    pub escrow_funded: Option<bool>,
    pub escrow_tx_hash: Option<String>,
}

#[derive(Deserialize)]
pub struct ApplyFeaturePayload {
    pub applicant_address: String,
    pub pitch: String,
}

#[derive(Deserialize)]
pub struct SelectBuilderPayload {
    pub application_id: Uuid,
}

#[derive(Deserialize)]
pub struct SubmitFeaturePrPayload {
    pub pr_url: String,
    pub pr_commit_sha: Option<String>,
}

#[derive(Deserialize)]
pub struct AdminVerifyFeaturePayload {
    pub pr_commit_sha: Option<String>,
    pub onchain_proof_tx: Option<String>,
}

#[derive(Deserialize)]
pub struct ChallengeFeaturePayload {
    pub reason: String,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct DisputeRecord {
    pub id: Uuid,
    pub onchain_dispute_id: String,
    pub contribution_onchain_id: String,
    pub feature_id: Option<Uuid>,
    pub project_id: Option<Uuid>,
    pub challenger: String,
    pub opened_by_role: String,
    pub builder_address: Option<String>,
    pub owner_address: Option<String>,
    pub reason: String,
    pub counter_response: Option<String>,
    pub stake_amount: String,
    pub status: String,
    pub resolution: Option<String>,
    pub resolution_notes: Option<String>,
    pub resolved_by: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub resolved_at: Option<chrono::DateTime<chrono::Utc>>,
}

#[derive(Deserialize)]
pub struct CreateDisputePayload {
    pub feature_id: Uuid,
    pub reason: String,
    pub onchain_dispute_id: Option<String>,
}

#[derive(Deserialize)]
pub struct RespondDisputePayload {
    pub response: String,
}

#[derive(Deserialize)]
pub struct ResolveDisputePayload {
    pub resolution: String, // "builder_won" | "owner_won" | "revision_ordered"
    pub notes: Option<String>,
    pub settlement_tx_hash: Option<String>,
}

#[derive(Deserialize)]
pub struct ResolveFeaturePayload {
    pub action: String, // "complete" | "slash"
    pub settlement_tx_hash: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateContributionPayload {
    pub onchain_id: Option<String>,
    pub contributor_address: String,
    pub category_id: String,
    pub evidence_hash: String,
    pub ipfs_metadata_uri: String,
    pub project_id: Option<Uuid>,
}

#[derive(Deserialize)]
pub struct ReviewContributionPayload {
    pub action: String,
    pub quality_multiplier_bps: Option<i32>,
    pub impact_multiplier_bps: Option<i32>,
    pub calculated_reputation: Option<String>,
    pub rejection_reason: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateMemberPayload {
    pub wallet_address: String,
    pub identity_nullifier: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateProposalPayload {
    pub onchain_proposal_id: Option<String>,
    pub proposer: String,
    pub title: String,
    pub description_ipfs_cid: Option<String>,
    pub start_block: Option<i64>,
    pub end_block: Option<i64>,
}
