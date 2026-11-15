# Reputation-Based Governance: System Architecture & Design Specification

## 1. Protocol Objectives

The Reputation-Based Governance Protocol replaces plutocratic token-weighted governance with a meritocratic, contribution-anchored governance model. In traditional token-weighted DAOs (1 token = 1 vote), governance power is monopolized by capital concentration, vulnerable to flash-loan attacks, speculative voting, and misaligned economic incentives.

The primary objectives of this protocol are:
1. **Meritocratic Governance**: Voting power is earned strictly through verifiable contributions to the DAO rather than capital investment.
2. **Non-Transferability (Soulbound Reputation)**: Reputation tokens cannot be traded, staked, delegated out-of-band, sold, or borrowed.
3. **Continuous Relevance via Decay**: Reputation decays deterministically over time, preventing early contributors from maintaining indefinite governance capture without sustained participation.
4. **Verifiable & Attested Proof-of-Contribution**: Integration with the Ethereum Attestation Service (EAS) and IPFS ensures that every reputation unit minted traces back to cryptographically signed and publicly verifiable evidence.
5. **Decentralized Dispute Resolution**: A multi-tiered review and dispute challenge mechanism to penalize fraudulent attestations, malicious reviews, or duplicate contribution claims.
6. **Defensible Security & Timelocked Execution**: Role-Based Access Control (RBAC), emergency pauses, and governance timelocks ensure treasury operations and protocol parameter mutations adhere to verifiable delays.

---

## 2. Core Governance Use Cases

- **Treasury Allocation & Grants**: Initiating, voting on, and executing grants to contributors based on proposals passing reputation quorum.
- **Protocol Parameter Upgrades**: Adjusting category reward caps, decay rates, proposal thresholds, and reviewer quorum requirements.
- **Contract Upgrades & Emergency Actions**: Authorizing timelocked smart contract changes, pausing subsystems in response to detected anomalies, or revoking compromised member accounts.
- **Contribution Policy & Schema Definition**: Approving new EAS attestation schemas and contribution category multipliers.
- **Dispute Resolution & Slashing**: Resolving appeals on rejected contributions, slashing malicious reviewers, or burning fraudulently obtained reputation.

---

## 3. DAO Membership & Identity System

### 3.1 Membership Lifecycle
- **Eligible Statuses**:
  - `NonMember`: Unregistered address.
  - `Pending`: Registered and awaiting identity / Sybil verification.
  - `Active`: Verified member with rights to submit contributions, delegate, vote, and propose.
  - `Suspended`: Temporarily disabled due to active dispute or detected anomaly.
  - `Revoked`: Permanently removed due to confirmed malicious activity (slashed).

```
   [NonMember] ---> (Register & EAS Attestation) ---> [Pending]
                                                          |
                                                          v (Verification Pass)
   [Revoked] <--- (Severe Malice / Slashed) <--- [Active] <---> [Suspended] (In Dispute)
```

### 3.2 Member Roles & Permissions
1. **Member**: Standard active contributor with rights to submit contributions, cast votes, and participate in forum/dispute queries.
2. **Reviewer**: Authorized entity or committee member designated to review, attest, or reject submitted contribution evidence within specific categories.
3. **Arbitrator / Dispute Juror**: Independent role elected or randomly sampled from high-reputation members to adjudicate escalated disputes.
4. **Governor**: The Governor contract (`ReputationGovernor.sol`), which owns executable admin privileges on treasury and protocol registries.
5. **Guardian (Multisig Emergency Role)**: Limited role capable of triggering emergency pause and proposing security fixes; cannot bypass timelock on treasury assets.

---

## 4. Contribution Categories & Evidence Requirements

| Category ID | Category Name | Description | Accepted Evidence Sources | Base Reward Range |
|-------------|---------------|-------------|----------------------------|-------------------|
| `CAT_DEV` | Core Development | Smart contracts, backend indexer, frontend PRs | GitHub PR merge commit hash, EAS Attestation | 100 - 1000 Rep |
| `CAT_SEC` | Security & Auditing | Vulnerability reports, formal verification, reviews | GitHub Security Advisory, Audit Report Hash | 250 - 2500 Rep |
| `CAT_GOV` | Governance & Operations | Proposal drafting, forum moderation, community ops | IPFS Proposal link, EAS Attestation | 50 - 300 Rep |
| `CAT_DOC` | Documentation & Research | Technical specifications, docs, research papers | IPFS hash, GitHub PR, EAS Attestation | 50 - 400 Rep |
| `CAT_COMM`| Community Growth | Education, ecosystem onboarding, hackathon mentor | Verified Event Logs, EAS Attestation | 25 - 200 Rep |

### Evidence Requirements & Anti-Collision:
- Every contribution submission must contain:
  - `category`: Valid registered category ID.
  - `evidenceHash`: Keccak256 hash of canonical IPFS metadata (containing URLs, diffs, signatures).
  - `metadataURI`: `ipfs://<CID>` containing the JSON payload with contribution details.
  - `contributor`: Address of submitter (must match active member).
- `contributionId = keccak256(abi.encodePacked(contributor, category, evidenceHash, submissionTimestamp))`
- Submissions enforce an explicit deadline and evidence uniqueness check: if `evidenceHash` has previously been registered or rewarded, the transaction reverts with `DuplicateEvidence()`.

---

## 5. System Architecture Diagram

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
        RE["ReputationEngine.sol"]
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
        KEEPER["Chainlink Automation / Decay Keeper"]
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
    CV --> RE
    RE -->|Mint / Update| RT
    KEEPER -->|Trigger Decay Checkpoint| RDM
    RDM -->|Decay Adjustment| RT
    RT --> RD
    RD -->|Voting Power Checkpoint| RG
    RG -->|Queue / Execute| TL
    TL -->|Execute Actions| TR
    TL -->|Update Policy| RE
    DM -->|Slash / Burn| RT

    RT -.->|Events| IDX
    CR -.->|Events| IDX
    RG -.->|Events| IDX
    IDX --> PG
    PG --> BE
    BE --> DAPP
    SDK --> DAPP
```

---

## 6. Reputation Scoring & Mathematical Model

### 6.1 Reward Formula
The reputation minted for an approved contribution $i$ is calculated deterministically as:
$$R_i = \min\left(R_{\text{cap}}(c), \; B(c) \times Q_i \times I_i\right)$$
Where:
- $c \in \text{Categories}$ is the contribution category.
- $B(c)$ is the category base score (defined with 18 decimals fixed-point precision).
- $Q_i \in [0.5, 2.0]$ is the Quality Multiplier assigned by accredited reviewers (scaled by $10^4$, e.g., $10000 = 1.0\times$).
- $I_i \in [0.5, 3.0]$ is the Impact Multiplier based on measurable scope and deliverables.
- $R_{\text{cap}}(c)$ is the absolute ceiling per single contribution in category $c$.

### 6.2 Epoch Decay Formula (Lazy Checkpoint Decay)
To prevent perpetual governance concentration by inactive members, voting power decays smoothly using an exponential half-life model calculated on-demand (lazily):
$$R(t) = R(t_0) \times (1 - \delta)^{\Delta epochs}$$
Where:
- $\delta$ is the per-epoch decay rate (e.g., $2\%$ per epoch of 30 days).
- $\Delta epochs = \lfloor (t - t_0) / T_{\text{epoch}} \rfloor$.
- When a member interacts with the protocol (votes, delegates, or earns reputation), their balance is updated to the decayed value before executing the state mutation.
- Global checkpoints store `(blockNumber, timestamp, rawReputation, decayedReputation)`.

---

## 7. Reputation Delegation Policy

1. **Non-Transferability Invariant**: Delegation only delegates **voting power** for governance proposals; the underlying reputation tokens remain strictly bound to the delegator's soulbound account.
2. **1-to-1 Delegation**: An account may delegate their voting weight to exactly one delegatee at a time.
3. **No Redelegation (No Transitive Delegation)**: If Account A delegates to Account B, and Account B delegates to Account C, Account C votes with $(R_B + R_C)$ only if B has not redelegated; transitive delegation chains $(A \to B \to C)$ are explicitly disallowed to prevent cyclic loops and delegation monopolies.
4. **Historical Checkpoints**: Delegation voting power is checkpointed historically using block-level snapshots matching OpenZeppelin Governor checkpoints, ensuring post-proposal delegation changes cannot affect past proposal snapshots.

---

## 8. Governance Lifecycle & Voting Model

```mermaid
stateDiagram-v2
    [*] --> Draft: Author creates proposal
    Draft --> Pending: Meets proposal threshold (Rep >= 500)
    Pending --> Active: Voting Delay elapsed (e.g. 2 days / 14,400 blocks)
    Active --> Succeeded: Voting period closed & Quorum met & For > Against
    Active --> Defeated: Quorum not met OR Against >= For
    Succeeded --> Queued: Enqueued into GovernanceTimelock
    Queued --> Executed: Timelock delay (min 2 days) elapsed
    Queued --> Cancelled: Cancelled by Guardian / Proposer below threshold
    Active --> Cancelled: Proposer reputation drops below threshold
    Defeated --> [*]
    Executed --> [*]
    Cancelled --> [*]
```

### 8.1 Voting Weight Model
The protocol implements **Capped Reputation Voting** with an option for **Sub-linear / Quadratic Reputation Weighting**:
- Default Model: Capped Linear Voting:
  $$V(u) = \min(R_u, \; V_{\text{cap}})$$
  Where $V_{\text{cap}} = 5\%$ of total active decayed reputation supply. This guarantees that no single whale can dictate proposal outcomes or veto consensus unilaterally.
- Proposal Snapshot: Fixed at the block where the proposal transitions from `Pending` to `Active`.

---

## 9. Sybil Resistance & Member Recovery

1. **Sybil Resistance Architecture**:
   - Member registration requires an authentic EAS credential verifying unique personhood (e.g., Gitcoin Passport score $\ge 20$ or WorldID verified credential).
   - Identity nullifier commitments prevent the same real-world identity from registering multiple Ethereum addresses.
2. **Account Recovery Mechanism**:
   - A member specifies a recovery address and a recovery timelock (7 days).
   - If an active key is compromised, a recovery request can be initiated with proof of identity nullifier ownership.
   - Slashed reputation is non-recoverable; recovery transfers status and historic reputation only after a challenge window.

---

## 10. Dispute Resolution System

```
[Contribution Approved] ---> (48h Challenge Window) ---> [Reputation Mint Finalized]
         |
    (Disputed by Member staking min 100 Rep)
         v
   [In Dispute / Locked]
         |
   Adjudication by Jurors (Elected Dispute Committee)
   /                                               \
[Fraud Upheld]                               [Dispute Dismissed]
 - Submitter slashed (-100% Rep)              - Challenger stake slashed
 - Reviewer penalized                         - Contributor minted full Rep
 - Challenger rewarded
```

---

## 11. Protocol Trust Boundaries & Emergency Controls

- **Trust Boundaries**:
  - `ReputationGovernor` controls `GovernanceTimelock`.
  - `GovernanceTimelock` is the ultimate owner of `DAOTreasury`, `ReputationEngine`, and `ContributionRegistry`.
  - `ContributionVerifier` is constrained to registered EAS schemas and verified reviewer addresses.
  - Emergency multisig (`Guardian`) possesses `PAUSER_ROLE` to freeze submissions/disputes in emergencies, but **CANNOT** drain funds or mint reputation arbitrarily.
- **Circuit Breakers**:
  - Maximum reputation issuance cap per epoch (e.g., no more than $10\%$ total supply expansion within 30 days).
  - Anomaly pause: if single-block minting exceeds threshold, minting pauses automatically pending verification.

---

## 12. Protocol Invariants

1. **Soulbound Non-Transferability**: No reputation balance can be transferred from address $A$ to address $B$ via `transfer`, `transferFrom`, or approval mechanisms.
2. **Conservation of Supply**: Total supply of reputation equals the sum of individual balances: $\sum_{u} R(u) = R_{\text{total}}$.
3. **No Duplicate Reward**: A contribution evidence hash $H$ can trigger reputation minting at most once across the entire protocol lifetime.
4. **Historical Snapshot Immutability**: Voting power $V(u, B)$ evaluated at snapshot block $B$ is constant for all future blocks $B' > B$.
5. **No Negative Balances**: Revocation or decay cannot reduce any member's reputation balance below zero ($R(u) \ge 0$).
6. **No Timelock Bypass**: Every state-changing transaction on the Treasury or Core registries originating from governance must spend at least `minDelay` seconds queued in `GovernanceTimelock`.
