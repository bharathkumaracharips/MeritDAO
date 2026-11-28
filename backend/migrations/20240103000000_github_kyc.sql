-- Add GitHub KYC fields to members table (1-to-1 unique binding)
ALTER TABLE members
    ADD COLUMN IF NOT EXISTS github_username VARCHAR(64) UNIQUE,
    ADD COLUMN IF NOT EXISTS github_id BIGINT UNIQUE,
    ADD COLUMN IF NOT EXISTS github_avatar_url TEXT;
