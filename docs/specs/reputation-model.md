# Reputation Engine & Mathematical Specifications

## 1. Overview
The Reputation System dictates how contributors earn, maintain, delegate, decay, and potentially forfeit governance reputation within the DAO. All calculations are executed in Solidity using 18-decimal fixed-point precision with strict bounds checking.

---

## 2. Mathematical Formalization

### 2.1 Fixed-Point Representation
All numerical multipliers and scores are represented with 18 decimal places ($1.0 \times 10^{18} \equiv 1 \text{ WAD}$):
```solidity
uint256 internal constant WAD = 1e18;
uint256 internal constant BPS_DIVISOR = 10_000; // 100% = 10,000 bps
```

### 2.2 Category Base Multipliers & Caps

| Category Identifier | Category Name | Base Reward ($B_c$) | Quality Range ($Q$) | Impact Range ($I$) | Single Contribution Cap ($R_{cap}$) | Category Epoch Cap |
|---------------------|---------------|-------------------|---------------------|--------------------|-----------------------------------|--------------------|
| `0x01` | `CAT_DEV` | 500 WAD | 0.5x - 2.0x | 0.5x - 3.0x | 3,000 WAD | 50,000 WAD |
| `0x02` | `CAT_SEC` | 1,000 WAD | 0.7x - 2.5x | 1.0x - 4.0x | 10,000 WAD | 40,000 WAD |
| `0x03` | `CAT_GOV` | 200 WAD | 0.5x - 1.5x | 0.5x - 2.0x | 600 WAD | 15,000 WAD |
| `0x04` | `CAT_DOC` | 250 WAD | 0.6x - 1.8x | 0.5x - 2.0x | 900 WAD | 20,000 WAD |
| `0x05` | `CAT_COMM` | 100 WAD | 0.5x - 1.5x | 0.5x - 2.0x | 300 WAD | 10,000 WAD |

### 2.3 Issuance Formula
$$R_{\text{raw}} = \frac{B_c \times Q \times I}{10^8}$$
Where:
- $Q$ is Quality in Basis Points ($5000 = 0.5\times$, $20000 = 2.0\times$).
- $I$ is Impact in Basis Points ($5000 = 0.5\times$, $30000 = 3.0\times$).
$$R_{\text{mint}} = \min(R_{\text{raw}}, \; R_{\text{cap}}(c))$$

### 2.4 Earning Frequency Limits
- Maximum submissions per member per category per epoch: $N_{\text{max}} = 10$.
- Cooldown period between consecutive submissions by the same member: $\Delta t_{\text{cooldown}} = 24 \text{ hours}$.

---

## 3. Reputation Decay Model

### 3.1 Lazy Decay Mathematics
To minimize on-chain gas costs, the protocol avoids iterative loops over all accounts. Instead, decay is calculated **lazily** upon member interaction or snapshot retrieval.

The continuous exponential decay equation is discretized by epoch:
$$R(t) = R(t_0) \times (1 - d)^{\Delta k}$$
Where:
- $d = \text{decayRateBps} / 10000$ (e.g. 200 bps = 2% per epoch).
- Epoch duration: $T_{\text{epoch}} = 30 \text{ days} = 2,592,000 \text{ seconds}$.
- $\Delta k = \lfloor (t - \text{lastUpdateTimestamp}) / T_{\text{epoch}} \rfloor$.

For $\Delta k \ge 1$, we apply binary exponentiation:
$$\text{decayFactor} = \text{wadPow}(10^{18} - (d \times 10^{14}), \; \Delta k)$$
$$R_{\text{new}} = \frac{R_{\text{old}} \times \text{decayFactor}}{10^{18}}$$

If $\Delta k > 50$ epochs (approx 4 years of total dormancy), the balance asymptotically reduces to zero ($R(t) = 0$).

---

## 4. Delegation Mechanics

### 4.1 Delegation Rules & Invariants
1. **Self-Delegation by Default**: Upon registration, each member's voting power is delegated to themselves:
   $$\text{delegates}(u) = u$$
2. **Explicit Delegation Assignment**:
   A member may call `delegate(address newDelegate)`.
   - If `newDelegate == address(0)`, delegation reverts with `InvalidDelegate()`.
   - If `newDelegate == address(this)`, it reverts.
   - The delegator's raw tokens remain in their own balance; only checkpoints in `ReputationDelegation` are updated:
   $$\text{votingPower}(u_{\text{oldDelegate}}) \leftarrow \text{votingPower}(u_{\text{oldDelegate}}) - R_u$$
   $$\text{votingPower}(u_{\text{newDelegate}}) \leftarrow \text{votingPower}(u_{\text{newDelegate}}) + R_u$$
3. **No Secondary Delegation**: If $A$ delegates to $B$, $B$'s delegation to $C$ will only transfer $B$'s own reputation $R_B$, not $(R_A + R_B)$. This guarantees acyclic delegation trees of maximum depth 1.

---

## 5. Revocation & Penalty Policies

| Offense Severity | Trigger Event | Penalty | Action Taken |
|------------------|---------------|---------|--------------|
| **Low** | Unintentional duplicate submission | 0% Rep | Submission marked rejected |
| **Medium** | Low-quality or plagiarized evidence | 25% of category reputation | Category balance slashed, 30-day submission cooldown |
| **High** | Forged EAS attestation / Sybil attempt | 100% Rep | Complete balance burned, Member status set to `Revoked` |
| **Critical** | Malicious reviewer colluding to mint fake rep | 100% Rep + Slashed Stake | Reviewer credentials revoked, address permanently blacklisted |

All revocations emit `ReputationRevoked(address indexed member, uint256 amountBurned, string reason, bytes evidenceRef)`.
