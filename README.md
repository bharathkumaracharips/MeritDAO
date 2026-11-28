# MeritDAO

> **A meritocratic, reputation-backed bounty and delivery protocol on EVM—combining Google OAuth anti-sybil identity, pre-funded ETH escrows, an on-chain Project Proof Tree, and deterministic dispute & cancellation settlements.**

---

## 1. Core Protocol Design

- **Google-First Anti-Sybil Identity**: First-time users must authenticate with Google Identity Services (`oauth2.googleapis.com/tokeninfo`) before binding a MetaMask wallet (`POST /api/auth/bind-wallet`), preventing slashed builders from spinning up fresh wallets. Returning users can sign in with either Google or MetaMask, and lost wallets can be recovered via Google re-verification.
- **Pre-Funded Escrows (`DAOTreasury.sol`)**: Project owners must deposit ETH bounties into `DAOTreasury.fundFeatureBounty` *before* a project is created.
- **On-Chain Tree of Proof (`ProjectProofTree.sol`)**: Every project anchors a cryptographic tree linking `projectId` → `owner` → `featureIds[]` → `worker` wallets → Admin-verified `commitSha`, `prUrlHash`, and `block.timestamp`, updating a cumulative `rootHash`.
- **Admin PR Verification & 48h Cooldown**: Submitted PRs reach Admins first (never the owner directly) to lock commit history on-chain and start a 48h cooldown. Both parties can unlock instant payout via `agreeInstantRelease`.
- **Anti-Rug Deletion Protection**: Direct `DELETE` is blocked (`409 Conflict`) while builders are active. Cancellation routes through Admin settlement (`autoSettleCancelledFeatures`: 100% payout for verified PRs, 25% kill-fee for active mid-work, 100% refund for unassigned features, and zero REP slash).
- **Deterministic Disputes (`DisputeManager` + `DAOTreasury`)**: Arbitrators resolve escalated feature disputes atomically (`BuilderWon`, `OwnerWon`, `Split50_50`, `RevisionOrdered`).

---

## 2. Tech Stack

- **Smart Contracts**: Solidity `0.8.24`, Hardhat v3, OpenZeppelin v5, Viem
- **Backend API**: Rust (Axum, SQLx, Tokio, `ethers`, `reqwest`), PostgreSQL 16
- **Frontend**: Next.js 16 (App Router, Turbopack), Wagmi v3, Viem, TanStack Query, Tailwind CSS, Google Identity Services

---

## 3. Repository Structure

- `contracts/src/projects/ProjectProofTree.sol` — On-chain Project Root → Features → Workers → Verified PR Commit proofs
- `contracts/src/treasury/DAOTreasury.sol` — Pre-funded feature escrows, 48h cooldowns, mutual instant release, auto-cancellation, and dispute settlements
- `contracts/src/tokens/ReputationToken.sol` — ERC-5192 non-transferable Soulbound REP
- `backend/crates/api/src/` — Modular Axum REST API (`main.rs`, `state.rs`, `models.rs`, `routes/auth.rs`, `projects.rs`, `features.rs`, `disputes.rs`, `members.rs`)
- `frontend/src/app/` — Next.js pages (`/`, `/projects`, `/projects/[id]`, `/contributions`, `/disputes`, `/members`, `/treasury`, `/profile`, `/architecture`)

---

## 4. Local Development & Verification

### Smart Contracts
```bash
npm --prefix contracts test
npm --prefix contracts run node
npm --prefix contracts run deploy:local
```

### Rust Backend API
```bash
cd backend && cargo build -p reputation-api
cd backend && cargo run -p reputation-api
```

### Next.js Frontend
```bash
npm --prefix frontend run build
npm --prefix frontend run dev
```
