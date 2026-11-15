# Reputation-Based Governance Protocol

> **A meritocratic, contribution-anchored DAO governance framework on EVM, powered by soulbound non-transferable reputation, Ethereum Attestation Service (EAS), and dynamic epoch decay.**

[![Smart Contracts CI](https://github.com/reputation-dao/protocol/actions/workflows/contracts.yml/badge.svg)](.github/workflows/contracts.yml)
[![Rust Backend CI](https://github.com/reputation-dao/protocol/actions/workflows/backend.yml/badge.svg)](.github/workflows/backend.yml)
[![Frontend CI](https://github.com/reputation-dao/protocol/actions/workflows/frontend.yml/badge.svg)](.github/workflows/frontend.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## 1. Overview & Protocol Objectives

Traditional DeFi and DAO governance (1 token = 1 vote) suffers from fundamental structural vulnerabilities:
1. **Plutocratic Governance Capture**: Capital wealth dictates voting outcomes, disenfranchising active builders.
2. **Flash-Loan Governance Attacks**: Uncollateralized borrowing allows malicious actors to borrow voting power and drain treasuries in a single transaction block.
3. **Passive Hegemony & Stagnation**: Early token recipients retain perpetual governance dominance without sustained participation.

**Reputation-Based Governance** replaces token-weighted voting with a contribution-anchored meritocracy:
- **Soulbound Reputation (ERC-5192)**: Voting power cannot be bought, sold, transferred, or borrowed in flash loans.
- **Verifiable Proof of Contribution**: Integrated with **Ethereum Attestation Service (EAS)** and IPFS to cryptographically verify work deliverables.
- **Dynamic Lazy Decay**: Reputation deterministically decays across 30-day epochs ($2\%$ per epoch), ensuring voting power reflects continuous active contributions.
- **Decentralized Dispute Resolution**: A 48-hour challenge window with slashing penalties protects the protocol from fraudulent submissions and reviewer collusion.
- **Timelocked Treasury Execution**: All governance proposals spend a minimum of 48 hours in `GovernanceTimelock` before executing treasury disbursements.

---

## 2. System Architecture

```mermaid
flowchart TD
    subgraph Identity & Evidence Layer
        EAS["Ethereum Attestation Service (EAS)"]
        IPFS["IPFS Evidence Storage"]
        IDP["Sybil-Resistance Provider (Gitcoin Passport / WorldID)"]
    end

    subgraph Core Protocol Contracts
        MR["MembershipRegistry.sol"]
        CR["ContributionRegistry.sol"]
        CV["ContributionVerifier.sol"]
        RT["ReputationToken.sol (ERC-5192 Soulbound)"]
        RDM["ReputationDecayManager.sol"]
        RD["ReputationDelegation.sol"]
        RG["ReputationGovernor.sol"]
        TL["GovernanceTimelock.sol"]
        DM["DisputeManager.sol"]
        TR["DAOTreasury.sol"]
    end

    subgraph Off-Chain & Indexing Stack
        IDX["Rust Event Indexer"]
        BE["Axum REST API"]
        PG[(PostgreSQL)]
    end

    subgraph Client Layer
        DAPP["Next.js + Wagmi / Viem dApp"]
        SDK["TypeScript Protocol SDK"]
    end

    IDP --> MR
    IPFS --> CR
    EAS --> CV
    MR --> CR
    CR --> CV
    CV --> RT
    RDM -->|Decay Adjustment| RT
    RT --> RD
    RD -->|Voting Power Checkpoint| RG
    RG -->|Queue / Execute| TL
    TL -->|Disburse Funds| TR
    DM -->|Slashing| RT

    RT -.->|Events| IDX
    CR -.->|Events| IDX
    RG -.->|Events| IDX
    IDX --> PG
    PG --> BE
    BE --> DAPP
    SDK --> DAPP
```

---

## 3. Tech Stack

- **Smart Contracts**: Solidity `^0.8.20`, OpenZeppelin v5 Contracts, Foundry
- **Identity & Attestations**: Ethereum Attestation Service (EAS), Sybil Nullifiers
- **Backend & Indexer**: Rust 2021, Axum, SQLx, Tokio, Ethers-rs
- **Database**: PostgreSQL 16
- **Decentralized Storage**: IPFS (Kubo)
- **Frontend dApp**: Next.js 14 (App Router), TypeScript, Tailwind CSS, Wagmi, Viem
- **Client SDK**: `@reputation-dao/sdk` (TypeScript)
- **CI/CD**: GitHub Actions

---

## 4. Critical Protocol Invariants

1. **Soulbound Non-Transferability**: No reputation balance can be transferred via `transfer`, `transferFrom`, or `approve`. Any transfer call reverts unconditionally with `SoulboundNonTransferable()`.
2. **Conservation of Supply**: The aggregate of all individual reputation balances equals total supply ($\sum R_u = R_{\text{total}}$).
3. **No Duplicate Rewards**: Evidence content hashes are indexed uniquely; identical evidence cannot receive rewards more than once.
4. **Historical Snapshot Immutability**: Voting power at proposal snapshot block $B$ remains permanent and is immune to post-snapshot delegations or mints.
5. **Acyclic Delegation**: Non-transitive delegation ensures no cyclic delegation loops and prevents indirect voting monopolies.
6. **No Timelock Bypass**: Every state mutation on the DAO Treasury or protocol registry must spend at least 48 hours queued in `GovernanceTimelock`.

---

## 5. Repository Layout

```
Reputation-Based_Governance/
├── ROADMAP.md                 # Complete 31-phase progress tracking checklist
├── README.md                  # Protocol documentation and technical guide
├── docker-compose.yml         # Local stack (PostgreSQL + IPFS)
├── contracts/                 # EVM Smart Contracts
│   ├── foundry.toml           # Foundry build configuration
│   ├── remappings.txt         # OpenZeppelin import remappings
│   ├── src/
│   │   ├── core/              # Membership, Contributions, Verifier, Token, Decay
│   │   ├── governance/        # ReputationGovernor, Timelock, VotesAdapter
│   │   ├── treasury/          # DAOTreasury
│   │   ├── interfaces/        # Protocol contract interfaces
│   │   └── libraries/         # FixedPointMath, Types, Errors, Events
│   └── test/                  # Invariant and unit tests
├── backend/                   # Rust Backend & Indexer
│   ├── Cargo.toml             # Cargo workspace manifest
│   ├── migrations/            # PostgreSQL database migrations
│   └── crates/
│       ├── api/               # Axum REST API
│       ├── indexer/           # Reorg-safe event indexer
│       ├── verifier/          # GitHub PR verification worker
│       └── common/            # Shared models, errors, config
├── frontend/                  # Next.js 14 Web3 dApp
│   ├── src/app/               # App Router pages (Overview, Contributions, Governance)
│   └── tailwind.config.js     # Tailwind styling
├── sdk/                       # TypeScript Client SDK
└── docs/                      # Technical specifications and threat models
    ├── architecture/          # System design & architecture diagrams
    └── specs/                 # Mathematical reputation scoring, decay & threat model
```

---

## 6. Smart Contract Compilation & Testing

Compile all smart contracts using the Solidity compiler:
```bash
solc --base-path . --include-path ./node_modules --optimize contracts/src/core/*.sol contracts/src/governance/*.sol contracts/src/treasury/*.sol
```

Run test suite:
```bash
solc --base-path . --include-path ./node_modules contracts/test/ReputationProtocol.t.sol
```

---

## 7. Local Infrastructure Setup

To spin up local PostgreSQL and IPFS instances:
```bash
docker-compose up -d
```

Start the Rust Axum API:
```bash
cargo run --manifest-path backend/Cargo.toml -p reputation-api
```

Start the Next.js frontend dApp:
```bash
cd frontend && npm install && npm run dev
```

---

## 8. License

MIT License &copy; 2026 Reputation DAO Contributors.
