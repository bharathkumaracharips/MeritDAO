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
  raw_reputation: string;
  decayed_reputation: string;
  delegated_to: string | null;
  registered_at: string;
  last_active_at: string;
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

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${protocolConfig.apiUrl}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`API request failed (${res.status}): ${path}`);
  }
  return res.json() as Promise<T>;
}

export function fetchHealth(): Promise<HealthResponse> {
  return apiGet<HealthResponse>("/health");
}

export function fetchLeaderboard(page = 1, limit = 100): Promise<Member[]> {
  return apiGet<Member[]>(`/api/reputation/leaderboard?page=${page}&limit=${limit}`);
}

export function fetchContributions(page = 1, limit = 20): Promise<Contribution[]> {
  return apiGet<Contribution[]>(`/api/contributions?page=${page}&limit=${limit}`);
}

export function fetchProposals(): Promise<GovernanceProposal[]> {
  return apiGet<GovernanceProposal[]>("/api/governance/proposals");
}

export function fetchMemberProfile(address: string): Promise<Member> {
  return apiGet<Member>(`/api/members/${encodeURIComponent(address)}`);
}
