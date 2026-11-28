import { protocolConfig } from "./config";

export type MembershipStatus =
  | "non_member"
  | "pending"
  | "active"
  | "suspended"
  | "revoked";

export interface Member {
  id: string;
  wallet_address: string;
  identity_nullifier: string | null;
  status: MembershipStatus;
  role: string;
  github_username: string | null;
  github_id: number | null;
  github_avatar_url: string | null;
  social_provider: string | null;
  social_id: string | null;
  social_handle: string | null;
  avatar_url: string | null;
  raw_reputation: string;
  decayed_reputation: string;
  delegated_to: string | null;
  registered_at: string;
  last_active_at: string;
}

export interface Project {
  id: string;
  slug: string;
  name: string;
  description: string;
  repo_url: string;
  lead_address: string;
  creator_address: string;
  status: string;
  min_bounty_eth: string;
  max_bounty_eth: string;
  admin_reviewed_by: string | null;
  rejection_reason: string | null;
  deletion_reason: string | null;
  deletion_requested_at: string | null;
  proof_tree_root_hash: string | null;
  onchain_tree_tx: string | null;
  category_id: string;
  base_reward: string;
  max_reward_cap: string;
  min_quality_bps: number;
  max_quality_bps: number;
  min_impact_bps: number;
  max_impact_bps: number;
  created_at: string;
}

export interface ProjectFeature {
  id: string;
  project_id: string;
  title: string;
  requirements: string;
  difficulty: "easy" | "medium" | "hard" | "critical" | string;
  bounty_amount: string;
  auto_reputation: string;
  slash_penalty: string;
  deadline_days: number;
  status:
    | "open_for_applications"
    | "in_progress"
    | "submitted"
    | "completed"
    | "slashed"
    | string;
  assigned_address: string | null;
  assigned_at: string | null;
  due_at: string | null;
  pr_url: string | null;
  pr_commit_sha: string | null;
  admin_pr_verified: boolean;
  admin_verified_by: string | null;
  admin_verified_at: string | null;
  onchain_proof_tx: string | null;
  owner_challenge_reason: string | null;
  challenged_at: string | null;
  cooldown_hours: number;
  cooldown_ends_at: string | null;
  owner_approved_release: boolean;
  builder_approved_release: boolean;
  escrow_funded: boolean;
  escrow_tx_hash: string | null;
  settlement_tx_hash: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface FeatureApplication {
  id: string;
  feature_id: string;
  applicant_address: string;
  applicant_rep_snapshot: string;
  applicant_social_handle: string | null;
  pitch: string;
  status: "pending" | "selected" | "not_selected" | string;
  created_at: string;
}

export type ContributionStatus =
  | "submitted"
  | "under_review"
  | "approved"
  | "challenged"
  | "finalized"
  | "rejected"
  | "slashed";

export interface Contribution {
  id: string;
  onchain_id: string;
  contributor_address: string;
  category_id: string;
  evidence_hash: string;
  ipfs_metadata_uri: string;
  status: ContributionStatus;
  quality_multiplier_bps: number;
  impact_multiplier_bps: number;
  calculated_reputation: string;
  eas_attestation_uid: string | null;
  project_id: string | null;
  rejection_reason: string | null;
  submitted_at: string;
  finalized_at: string | null;
}

export interface GovernanceProposal {
  id: string;
  onchain_proposal_id: string;
  proposer: string;
  title: string;
  description_ipfs_cid: string;
  for_votes: string;
  against_votes: string;
  abstain_votes: string;
  status: string;
  start_block: number;
  end_block: number;
  eta_timelock: string | null;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  timestamp: string;
}

export interface AuthSession {
  token: string;
  address: string;
  role: string;
  is_active_member: boolean;
  social_provider?: string | null;
  social_handle?: string | null;
  avatar_url?: string | null;
}

export interface SocialSession {
  social_token: string;
  social_provider: string;
  social_id: string;
  social_handle: string;
  avatar_url: string | null;
  bound_wallet: string | null;
  role: string | null;
  auth_session?: AuthSession | null;
}

export interface ProjectPull {
  number: number;
  title: string;
  html_url: string;
  state: string;
  author_login: string;
  created_at: string;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${protocolConfig.apiUrl}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`API request failed (${res.status}): ${path}`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export function fetchHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/health");
}

export function socialLogin(
  provider: "github" | "google",
  handleOrCredential: string
): Promise<SocialSession> {
  return apiRequest<SocialSession>("/api/auth/social", {
    method: "POST",
    body: JSON.stringify(
      provider === "google"
        ? { provider, credential: handleOrCredential }
        : { provider, handle: handleOrCredential }
    ),
  });
}

export function bindWalletWithSocial(
  payload: { address: string; signature: string; message: string },
  socialToken: string
): Promise<AuthSession> {
  return apiRequest<AuthSession>("/api/auth/bind-wallet", {
    method: "POST",
    headers: { Authorization: `Bearer ${socialToken}` },
    body: JSON.stringify(payload),
  });
}

export function recoverWalletWithSocial(
  payload: { new_address: string; signature: string; message: string },
  socialToken: string
): Promise<AuthSession> {
  return apiRequest<AuthSession>("/api/auth/recover-wallet", {
    method: "POST",
    headers: { Authorization: `Bearer ${socialToken}` },
    body: JSON.stringify(payload),
  });
}

export function fetchAuthNonce(address: string): Promise<{ nonce: string; message: string }> {
  return apiRequest<{ nonce: string; message: string }>(
    `/api/auth/nonce/${encodeURIComponent(address)}`
  );
}

export function verifyAuthSignature(payload: {
  address: string;
  signature: string;
  message: string;
}): Promise<AuthSession> {
  return apiRequest<AuthSession>("/api/auth/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchAuthMe(token: string): Promise<AuthSession> {
  return apiRequest<AuthSession>("/api/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function updateMemberRole(
  address: string,
  role: "admin" | "reviewer" | "arbitrator" | "member",
  token: string
): Promise<Member> {
  return apiRequest<Member>(`/api/members/${encodeURIComponent(address)}/role`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ role }),
  });
}

export function fetchLeaderboard(page = 1, limit = 100): Promise<Member[]> {
  return apiRequest<Member[]>(`/api/reputation/leaderboard?page=${page}&limit=${limit}`);
}

export function fetchProjects(): Promise<Project[]> {
  return apiRequest<Project[]>("/api/projects");
}

export function fetchProjectById(id: string): Promise<Project> {
  return apiRequest<Project>(`/api/projects/${id}`);
}

export function createProject(payload: {
  id?: string;
  slug: string;
  name: string;
  description: string;
  repo_url?: string;
  lead_address?: string;
  creator_address?: string;
  min_bounty_eth?: string;
  max_bounty_eth?: string;
  onchain_tree_tx?: string;
  category_id?: string;
}): Promise<Project> {
  return apiRequest<Project>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function moderateProject(
  id: string,
  payload: { action: "approve" | "reject"; rejection_reason?: string },
  token: string
): Promise<Project> {
  return apiRequest<Project>(`/api/projects/${id}/moderate`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export function updateProjectStatus(id: string, status: "active" | "archived" | "published"): Promise<Project> {
  return apiRequest<Project>(`/api/projects/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function deleteProject(id: string, token: string): Promise<void> {
  return apiRequest<void>(`/api/projects/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function requestProjectDeletion(
  id: string,
  reason: string,
  token: string
): Promise<Project> {
  return apiRequest<Project>(`/api/projects/${id}/request-deletion`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ reason }),
  });
}

export function resolveProjectDeletion(
  id: string,
  action: "approve_archive" | "reject_request",
  token: string
): Promise<Project> {
  return apiRequest<Project>(`/api/projects/${id}/resolve-deletion`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action }),
  });
}

export function fetchProjectFeatures(projectId: string): Promise<ProjectFeature[]> {
  return apiRequest<ProjectFeature[]>(`/api/projects/${projectId}/features`);
}

export function createProjectFeature(
  projectId: string,
  payload: {
    id?: string;
    title: string;
    requirements: string;
    difficulty: string;
    bounty_amount: string;
    deadline_days: number;
    escrow_funded?: boolean;
    escrow_tx_hash?: string;
  }
): Promise<ProjectFeature> {
  return apiRequest<ProjectFeature>(`/api/projects/${projectId}/features`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchFeatureApplications(featureId: string): Promise<FeatureApplication[]> {
  return apiRequest<FeatureApplication[]>(`/api/features/${featureId}/applications`);
}

export function applyForFeature(
  featureId: string,
  payload: { applicant_address: string; pitch: string }
): Promise<FeatureApplication> {
  return apiRequest<FeatureApplication>(`/api/features/${featureId}/apply`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function selectFeatureBuilder(
  featureId: string,
  applicationId: string
): Promise<ProjectFeature> {
  return apiRequest<ProjectFeature>(`/api/features/${featureId}/select`, {
    method: "POST",
    body: JSON.stringify({ application_id: applicationId }),
  });
}

export function submitFeaturePr(
  featureId: string,
  prUrl: string,
  prCommitSha?: string
): Promise<ProjectFeature> {
  return apiRequest<ProjectFeature>(`/api/features/${featureId}/submit`, {
    method: "POST",
    body: JSON.stringify({ pr_url: prUrl, pr_commit_sha: prCommitSha }),
  });
}

export function adminVerifyFeature(
  featureId: string,
  payload: { pr_commit_sha?: string; onchain_proof_tx?: string },
  token: string
): Promise<ProjectFeature> {
  return apiRequest<ProjectFeature>(`/api/features/${featureId}/admin-verify`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export function challengeFeature(
  featureId: string,
  reason: string,
  token: string
): Promise<ProjectFeature> {
  return apiRequest<ProjectFeature>(`/api/features/${featureId}/challenge`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ reason }),
  });
}

export function agreeFeatureRelease(
  featureId: string,
  token: string
): Promise<ProjectFeature> {
  return apiRequest<ProjectFeature>(`/api/features/${featureId}/agree-release`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface DisputeRecord {
  id: string;
  onchain_dispute_id: string;
  contribution_onchain_id: string;
  feature_id: string | null;
  project_id: string | null;
  challenger: string;
  opened_by_role: string;
  builder_address: string | null;
  owner_address: string | null;
  reason: string;
  counter_response: string | null;
  stake_amount: string;
  status: string;
  resolution: string | null;
  resolution_notes: string | null;
  resolved_by: string | null;
  created_at: string;
  resolved_at: string | null;
}

export function fetchDisputes(): Promise<DisputeRecord[]> {
  return apiRequest<DisputeRecord[]>("/api/disputes");
}

export function createDisputeRecord(
  payload: { feature_id: string; reason: string; onchain_dispute_id?: string },
  token: string
): Promise<DisputeRecord> {
  return apiRequest<DisputeRecord>("/api/disputes", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export function respondToDispute(
  disputeId: string,
  response: string,
  token: string
): Promise<DisputeRecord> {
  return apiRequest<DisputeRecord>(`/api/disputes/${disputeId}/respond`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ response }),
  });
}

export function resolveDisputeRecord(
  disputeId: string,
  payload: {
    resolution: "builder_won" | "owner_won" | "revision_ordered";
    notes?: string;
    settlement_tx_hash?: string;
  },
  token: string
): Promise<DisputeRecord> {
  return apiRequest<DisputeRecord>(`/api/disputes/${disputeId}/resolve`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export function resolveFeature(
  featureId: string,
  action: "complete" | "slash" | "cancel_compensate" | "cancel_refund",
  settlement_tx_hash?: string
): Promise<ProjectFeature> {
  return apiRequest<ProjectFeature>(`/api/features/${featureId}/resolve`, {
    method: "POST",
    body: JSON.stringify({ action, settlement_tx_hash }),
  });
}

export function fetchContributions(page = 1, limit = 50): Promise<Contribution[]> {
  return apiRequest<Contribution[]>(`/api/contributions?page=${page}&limit=${limit}`);
}

export function createContributionRecord(payload: {
  onchain_id?: string;
  contributor_address: string;
  category_id: string;
  evidence_hash: string;
  ipfs_metadata_uri: string;
  project_id?: string | null;
}): Promise<Contribution> {
  return apiRequest<Contribution>("/api/contributions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function reviewContributionRecord(
  id: string,
  payload: {
    action: "approve" | "reject" | "finalize";
    quality_multiplier_bps?: number;
    impact_multiplier_bps?: number;
    calculated_reputation?: string;
    rejection_reason?: string;
  }
): Promise<Contribution> {
  return apiRequest<Contribution>(`/api/contributions/${id}/review`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchProposals(): Promise<GovernanceProposal[]> {
  return apiRequest<GovernanceProposal[]>("/api/governance/proposals");
}

export function createMemberRecord(payload: {
  wallet_address: string;
  identity_nullifier?: string;
}): Promise<Member> {
  return apiRequest<Member>("/api/members", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createProposalRecord(payload: {
  onchain_proposal_id?: string;
  proposer: string;
  title: string;
  description_ipfs_cid?: string;
}): Promise<GovernanceProposal> {
  return apiRequest<GovernanceProposal>("/api/governance/proposals", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchProjectPulls(projectId: string): Promise<ProjectPull[]> {
  return apiRequest<ProjectPull[]>(`/api/projects/${projectId}/pulls`);
}

export function linkGithubAccount(payload: {
  address: string;
  github_username: string;
  signature: string;
  message: string;
}): Promise<Member> {
  return apiRequest<Member>("/api/github/link", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface ReputationLog {
  id: string;
  wallet_address: string;
  amount_delta: string;
  is_mint: boolean;
  reason: string;
  block_number: number;
  transaction_hash: string;
  created_at: string;
}

export interface WalletRecoveryLog {
  id: string;
  old_wallet: string;
  new_wallet: string;
  recovered_at: string;
}

export interface MemberFullProfile {
  member: Member;
  created_projects: Project[];
  assigned_features: ProjectFeature[];
  applications: FeatureApplication[];
  contributions: Contribution[];
  reputation_logs: ReputationLog[];
  recovery_logs: WalletRecoveryLog[];
}

export function fetchMemberProfile(address: string): Promise<Member> {
  return apiRequest<Member>(`/api/members/${encodeURIComponent(address)}`);
}

export function fetchMemberFullProfile(address: string): Promise<MemberFullProfile> {
  return apiRequest<MemberFullProfile>(`/api/members/${encodeURIComponent(address)}/full`);
}
