-- Social-first KYC, Wallet Recovery, Admin-Approved Projects, Features, Selection Round & Slashing

ALTER TABLE members
    ADD COLUMN IF NOT EXISTS social_provider VARCHAR(24),
    ADD COLUMN IF NOT EXISTS social_id VARCHAR(128) UNIQUE,
    ADD COLUMN IF NOT EXISTS social_handle VARCHAR(128),
    ADD COLUMN IF NOT EXISTS avatar_url TEXT;

CREATE TABLE IF NOT EXISTS wallet_recovery_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    old_wallet VARCHAR(42) NOT NULL,
    new_wallet VARCHAR(42) NOT NULL,
    recovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS creator_address VARCHAR(42) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS min_bounty_eth NUMERIC(36, 18) NOT NULL DEFAULT 0.05,
    ADD COLUMN IF NOT EXISTS max_bounty_eth NUMERIC(36, 18) NOT NULL DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS admin_reviewed_by VARCHAR(42),
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

CREATE TABLE IF NOT EXISTS project_features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    requirements TEXT NOT NULL,
    difficulty VARCHAR(24) NOT NULL DEFAULT 'medium',
    bounty_amount NUMERIC(36, 18) NOT NULL DEFAULT 0.1,
    auto_reputation NUMERIC(78, 0) NOT NULL DEFAULT 400,
    slash_penalty NUMERIC(78, 0) NOT NULL DEFAULT 150,
    deadline_days INT NOT NULL DEFAULT 7,
    status VARCHAR(32) NOT NULL DEFAULT 'open_for_applications',
    assigned_address VARCHAR(42),
    assigned_at TIMESTAMPTZ,
    due_at TIMESTAMPTZ,
    pr_url TEXT,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_features_project ON project_features(project_id);
CREATE INDEX IF NOT EXISTS idx_project_features_status ON project_features(status);

CREATE TABLE IF NOT EXISTS feature_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    feature_id UUID NOT NULL REFERENCES project_features(id) ON DELETE CASCADE,
    applicant_address VARCHAR(42) NOT NULL,
    applicant_rep_snapshot NUMERIC(78, 0) NOT NULL DEFAULT 0,
    applicant_social_handle VARCHAR(128),
    pitch TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(feature_id, applicant_address)
);

CREATE INDEX IF NOT EXISTS idx_feature_applications_feature ON feature_applications(feature_id);
