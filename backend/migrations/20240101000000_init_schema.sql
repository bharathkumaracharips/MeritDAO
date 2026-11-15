-- Reputation-Based Governance Database Schema

CREATE TYPE membership_status AS ENUM ('non_member', 'pending', 'active', 'suspended', 'revoked');
CREATE TYPE contribution_status AS ENUM ('submitted', 'under_review', 'approved', 'challenged', 'finalized', 'rejected', 'slashed');

CREATE TABLE IF NOT EXISTS members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address VARCHAR(42) UNIQUE NOT NULL,
    identity_nullifier VARCHAR(66) UNIQUE,
    status membership_status NOT NULL DEFAULT 'active',
    raw_reputation NUMERIC(78, 0) NOT NULL DEFAULT 0,
    decayed_reputation NUMERIC(78, 0) NOT NULL DEFAULT 0,
    delegated_to VARCHAR(42),
    metadata_uri TEXT,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_members_wallet ON members(wallet_address);
CREATE INDEX idx_members_nullifier ON members(identity_nullifier);
CREATE INDEX idx_members_reputation ON members(decayed_reputation DESC);

CREATE TABLE IF NOT EXISTS contributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    onchain_id VARCHAR(66) UNIQUE NOT NULL,
    contributor_address VARCHAR(42) NOT NULL REFERENCES members(wallet_address),
    category_id VARCHAR(66) NOT NULL,
    evidence_hash VARCHAR(66) UNIQUE NOT NULL,
    ipfs_metadata_uri TEXT NOT NULL,
    status contribution_status NOT NULL DEFAULT 'submitted',
    quality_multiplier_bps INT NOT NULL DEFAULT 10000,
    impact_multiplier_bps INT NOT NULL DEFAULT 10000,
    calculated_reputation NUMERIC(78, 0) NOT NULL DEFAULT 0,
    eas_attestation_uid VARCHAR(66),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finalized_at TIMESTAMPTZ
);

CREATE INDEX idx_contributions_contributor ON contributions(contributor_address);
CREATE INDEX idx_contributions_category ON contributions(category_id);
CREATE INDEX idx_contributions_status ON contributions(status);

CREATE TABLE IF NOT EXISTS reputation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address VARCHAR(42) NOT NULL,
    amount_delta NUMERIC(78, 0) NOT NULL,
    is_mint BOOLEAN NOT NULL,
    reason TEXT NOT NULL,
    block_number BIGINT NOT NULL,
    transaction_hash VARCHAR(66) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reputation_logs_wallet ON reputation_logs(wallet_address);
CREATE INDEX idx_reputation_logs_block ON reputation_logs(block_number);

CREATE TABLE IF NOT EXISTS governance_proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    onchain_proposal_id VARCHAR(78) UNIQUE NOT NULL,
    proposer VARCHAR(42) NOT NULL,
    title TEXT NOT NULL,
    description_ipfs_cid TEXT NOT NULL,
    for_votes NUMERIC(78, 0) NOT NULL DEFAULT 0,
    against_votes NUMERIC(78, 0) NOT NULL DEFAULT 0,
    abstain_votes NUMERIC(78, 0) NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'Pending',
    start_block BIGINT NOT NULL,
    end_block BIGINT NOT NULL,
    eta_timelock TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    onchain_dispute_id VARCHAR(66) UNIQUE NOT NULL,
    contribution_onchain_id VARCHAR(66) NOT NULL,
    challenger VARCHAR(42) NOT NULL,
    reason TEXT NOT NULL,
    stake_amount NUMERIC(78, 0) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS treasury_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_address VARCHAR(42) NOT NULL,
    recipient VARCHAR(42) NOT NULL,
    amount NUMERIC(78, 0) NOT NULL,
    proposal_id VARCHAR(78),
    transaction_hash VARCHAR(66) NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
