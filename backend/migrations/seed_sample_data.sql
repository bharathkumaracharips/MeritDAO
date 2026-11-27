-- Idempotent sample data for local MeritDAO development

INSERT INTO members (
    wallet_address,
    identity_nullifier,
    status,
    raw_reputation,
    decayed_reputation,
    delegated_to,
    metadata_uri
) VALUES
(
    '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
    '0x1111111111111111111111111111111111111111111111111111111111111111',
    'active',
    1850,
    1813,
    NULL,
    'ipfs://QmSampleMemberDeployerProfile'
),
(
    '0x70997970c51812dc3a010c7d01b50e0d17dc79c8',
    '0x2222222222222222222222222222222222222222222222222222222222222222',
    'active',
    2500,
    2450,
    NULL,
    'ipfs://QmSampleMemberSecurityAuditor'
),
(
    '0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc',
    '0x3333333333333333333333333333333333333333333333333333333333333333',
    'active',
    750,
    735,
    '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
    'ipfs://QmSampleMemberDocsContributor'
)
ON CONFLICT (wallet_address) DO NOTHING;

INSERT INTO contributions (
    onchain_id,
    contributor_address,
    category_id,
    evidence_hash,
    ipfs_metadata_uri,
    status,
    quality_multiplier_bps,
    impact_multiplier_bps,
    calculated_reputation,
    eas_attestation_uid,
    submitted_at,
    finalized_at
) VALUES
(
    '0xaaaa000000000000000000000000000000000000000000000000000000000001',
    '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
    'CAT_DEV',
    '0xbbbb000000000000000000000000000000000000000000000000000000000001',
    'ipfs://QmCoreDevDecayManagerPR84',
    'approved',
    15000,
    10000,
    750,
    '0xcccc000000000000000000000000000000000000000000000000000000000001',
    NOW() - INTERVAL '4 hours',
    NULL
),
(
    '0xaaaa000000000000000000000000000000000000000000000000000000000002',
    '0x70997970c51812dc3a010c7d01b50e0d17dc79c8',
    'CAT_SEC',
    '0xbbbb000000000000000000000000000000000000000000000000000000000002',
    'ipfs://QmSecurityAuditTimelockReview',
    'approved',
    20000,
    12500,
    2500,
    '0xcccc000000000000000000000000000000000000000000000000000000000002',
    NOW() - INTERVAL '3 days',
    NOW() - INTERVAL '1 day'
),
(
    '0xaaaa000000000000000000000000000000000000000000000000000000000003',
    '0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc',
    'CAT_DOC',
    '0xbbbb000000000000000000000000000000000000000000000000000000000003',
    'ipfs://QmProtocolSpecArchitectureDocs',
    'under_review',
    10000,
    10000,
    250,
    NULL,
    NOW() - INTERVAL '45 minutes',
    NULL
),
(
    '0xaaaa000000000000000000000000000000000000000000000000000000000004',
    '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
    'CAT_GOV',
    '0xbbbb000000000000000000000000000000000000000000000000000000000004',
    'ipfs://QmGovernanceEpochParametersProposal',
    'submitted',
    10000,
    10000,
    200,
    NULL,
    NOW() - INTERVAL '10 minutes',
    NULL
)
ON CONFLICT (onchain_id) DO NOTHING;

INSERT INTO governance_proposals (
    onchain_proposal_id,
    proposer,
    title,
    description_ipfs_cid,
    for_votes,
    against_votes,
    abstain_votes,
    status,
    start_block,
    end_block,
    eta_timelock
) VALUES
(
    '1001',
    '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
    'MIP-01: Activate 2% Monthly Reputation Decay Epoch',
    'QmProposalMIP01DecayEpoch',
    1813,
    120,
    50,
    'Active',
    100,
    36100,
    NULL
)
ON CONFLICT (onchain_proposal_id) DO NOTHING;
