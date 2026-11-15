# Protocol Threat Model & Security Invariants

## 1. Threat Assumptions & Adversary Profiles

### 1.1 Adversary Models
1. **Capital-Rich Adversary (Whale / Flash-Loan Attacker)**:
   - *Capability*: Can purchase massive capital in open markets, take out uncollateralized flash loans, or bribe liquid token holders.
   - *Mitigation*: Reputation is **Soulbound (ERC-5192 compliant)** and non-transferable. Voting power is strictly acquired via authenticated contribution attestations over time. Flash loans cannot borrow reputation.
2. **Sybil Attacker**:
   - *Capability*: Can generate arbitrary numbers of EVM keypairs to submit concurrent contributions or inflate voting numbers.
   - *Mitigation*: Mandatory EAS Personhood Attestation with unique identity nullifiers. Submissions undergo reviewer committee quorum and are subject to 48-hour challenge periods.
3. **Colluding / Malicious Reviewer**:
   - *Capability*: An authorized reviewer attempts to approve fraudulent or empty contributions to mint reputation for an accomplice.
   - *Mitigation*: Dual-review requirement for high-impact categories, 48-hour challenge dispute window, reviewer staking, and slashing penalties on collusion.
4. **Governance Capture Attacker**:
   - *Capability*: Accumulates high historic reputation and attempts a single hostile proposal to drain treasury or mutate core rules.
   - *Mitigation*: Capped voting power (max 5% of total active vote per entity), mandatory `GovernanceTimelock` (minimum 48 hours delay before execution), emergency multisig veto / pause capability during the timelock window.
5. **Dormant Reputation Whale**:
   - *Capability*: Early contributor who earned high reputation in early protocol history attempts to sway votes years later.
   - *Mitigation*: Automatic epoch decay reduces idle voting weight exponentially over time.

---

## 2. Attack Vectors & Mitigations Matrix

| Attack Vector | Vulnerability Precondition | Protocol Defense | Severity |
|---------------|----------------------------|------------------|----------|
| **Flash-Loan Governance Attack** | Transferable governance tokens | ERC-5192 Soulbound non-transferability; zero transfer methods | Critical (Mitigated) |
| **Sybil Account Splitting** | Free identity creation | EAS-based proof of uniqueness with nullifier registry | High (Mitigated) |
| **Duplicate Evidence Replay** | Same GitHub PR or doc submitted multiple times | `keccak256(evidenceHash)` uniqueness constraint in `ContributionRegistry` | High (Mitigated) |
| **Reviewer Collusion / Bribery** | Single reviewer authority | Randomized multi-reviewer assignment + Dispute window | High (Mitigated) |
| **Post-Snapshot Delegation Manipulation**| Dynamic voting weight lookup at proposal close | OpenZeppelin block-based historical checkpoints (`getPastVotes`) | Critical (Mitigated) |
| **Malicious Proposal Fast-Execution**| Zero or short timelock delay | Enforced `minDelay` $\ge 48\text{h}$ in `GovernanceTimelock` | Critical (Mitigated) |
| **Reentrancy on Treasury** | Unprotected external transfer calls | OpenZeppelin `ReentrancyGuard` + Checks-Effects-Interactions | High (Mitigated) |
| **Integer Overflow / Precision Loss** | Unchecked math in scoring/decay | Solidity 0.8.24 native checked arithmetic + fixed-point WAD libraries | Medium (Mitigated) |

---

## 3. Dispute Resolution Workflow

```mermaid
sequenceDiagram
    autonumber
    actor Contributor
    actor Reviewer
    actor Challenger
    participant Registry as ContributionRegistry
    participant Verifier as ContributionVerifier
    participant Dispute as DisputeManager
    participant Engine as ReputationEngine
    participant Token as ReputationToken

    Contributor->>Registry: submitContribution(category, evidenceHash, metadataURI)
    Reviewer->>Verifier: approveContribution(contributionId, quality, impact, easUID)
    Note over Verifier,Dispute: Enters 48-hour Challenge Window
    alt No Challenge Raised in 48h
        Contributor->>Engine: claimReputation(contributionId)
        Engine->>Token: mint(contributor, calculatedRep)
    else Challenger Disputed
        Challenger->>Dispute: openDispute(contributionId, evidence, stake)
        Dispute->>Verifier: lockContribution(contributionId)
        Note over Dispute: Dispute Committee Votes within 5 days
        alt Dispute Upheld (Fraud Proven)
            Dispute->>Registry: markFraudulent(contributionId)
            Dispute->>Challenger: returnStakeAndReward()
            Dispute->>Token: slash(contributor, penalty)
        else Dispute Dismissed
            Dispute->>Verifier: unlockContribution(contributionId)
            Dispute->>Registry: burnChallengerStake()
            Contributor->>Engine: claimReputation(contributionId)
        end
    end
```

---

## 4. Emergency Response & Circuit Breakers

1. **Granular Emergency Pause**:
   - `PAUSER_ROLE` granted to Guardian Multisig.
   - Independent pause toggles:
     - `pauseSubmissions()`: Freezes new contribution creation.
     - `pauseIssuance()`: Freezes reputation minting while allowing proposals to proceed.
     - `pauseGovernance()`: Halts new proposal creation and timelock executions during severe exploit investigations.
2. **Emergency Cancellation**:
   - Any malicious queued proposal can be cancelled during the timelock window by the Guardian or a threshold of active members.
3. **Treasury Spending Limits**:
   - Maximum 10% of liquid treasury reserves may be disbursed in any single proposal or within a 7-day rolling window without a supermajority (>66% vote and 7-day timelock).
