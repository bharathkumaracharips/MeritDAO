-- Track upfront treasury escrow and instant settlement hashes on project_features
ALTER TABLE project_features
    ADD COLUMN IF NOT EXISTS escrow_funded BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS escrow_tx_hash VARCHAR(66),
    ADD COLUMN IF NOT EXISTS settlement_tx_hash VARCHAR(66);
