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
