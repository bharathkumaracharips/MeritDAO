-- Track upfront treasury escrow and instant settlement hashes on project_features
ALTER TABLE project_features
    ADD COLUMN IF NOT EXISTS escrow_funded BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS escrow_tx_hash VARCHAR(66),
    ADD COLUMN IF NOT EXISTS settlement_tx_hash VARCHAR(66);

CREATE TABLE IF NOT EXISTS auth_sessions (
    token TEXT PRIMARY KEY,
    address VARCHAR(42) NOT NULL,
    role VARCHAR(24) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS social_sessions (
    social_token TEXT PRIMARY KEY,
    social_provider VARCHAR(24) NOT NULL,
    social_id VARCHAR(128) NOT NULL,
    social_handle VARCHAR(128) NOT NULL,
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE project_features
    ADD COLUMN IF NOT EXISTS pr_commit_sha VARCHAR(64),
    ADD COLUMN IF NOT EXISTS admin_pr_verified BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS admin_verified_by VARCHAR(42),
    ADD COLUMN IF NOT EXISTS admin_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS onchain_proof_tx VARCHAR(66),
    ADD COLUMN IF NOT EXISTS owner_challenge_reason TEXT,
    ADD COLUMN IF NOT EXISTS challenged_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cooldown_hours INTEGER NOT NULL DEFAULT 48,
    ADD COLUMN IF NOT EXISTS cooldown_ends_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS owner_approved_release BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS builder_approved_release BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE disputes
    ADD COLUMN IF NOT EXISTS feature_id UUID REFERENCES project_features(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS opened_by_role VARCHAR(24) NOT NULL DEFAULT 'owner',
    ADD COLUMN IF NOT EXISTS builder_address VARCHAR(42),
    ADD COLUMN IF NOT EXISTS owner_address VARCHAR(42),
    ADD COLUMN IF NOT EXISTS counter_response TEXT,
    ADD COLUMN IF NOT EXISTS resolution VARCHAR(32),
    ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
    ADD COLUMN IF NOT EXISTS resolved_by VARCHAR(42);

ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS deletion_reason TEXT,
    ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS proof_tree_root_hash VARCHAR(66),
    ADD COLUMN IF NOT EXISTS onchain_tree_tx VARCHAR(66);
