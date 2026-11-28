"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  GitBranch,
  Layers,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Scale,
  ShieldCheck,
  Workflow,
} from "lucide-react";

const GITHUB_BASE = "https://github.com/bharathkumaracharips/MeritDAO/blob/main";

interface ChapterMeta {
  id: string;
  number: string;
  title: string;
  subtitle: string;
}

const CHAPTERS: ChapterMeta[] = [
  {
    id: "vision",
    number: "01",
    title: "Protocol Vision",
    subtitle: "Merit-backed coordination without plutocracy",
  },
  {
    id: "identity",
    number: "02",
    title: "Google OAuth & Identity",
    subtitle: "Anti-sybil onboarding & wallet recovery",
  },
  {
    id: "projects",
    number: "03",
    title: "Projects & Escrow",
    subtitle: "Pre-funded bounties & deletion protection",
  },
  {
    id: "delivery",
    number: "04",
    title: "Selection & PR Proofs",
    subtitle: "Timelines, commit locking & Admin verification",
  },
  {
    id: "disputes",
    number: "05",
    title: "Cooldown & Disputes",
    subtitle: "Mutual force-release & Arbitrator rulings",
  },
  {
    id: "codebase",
    number: "06",
    title: "Flow & Codebase Map",
    subtitle: "Frontend, Backend & Smart Contracts on GitHub",
  },
  {
    id: "sequences",
    number: "07",
    title: "Sequence Diagrams",
    subtitle: "All perspectives & simulated scenarios",
  },
];

interface CodeEntry {
  name: string;
  path: string;
  role: string;
}

const CODEBASE_GROUPS: Array<{
  category: string;
  badge: string;
  items: CodeEntry[];
}> = [
  {
    category: "Frontend (Next.js · Wagmi · Viem)",
    badge: "TypeScript / React",
    items: [
      {
        name: "AuthProvider.tsx",
        path: "frontend/src/components/AuthProvider.tsx",
        role: "Manages persistent Bearer sessions, Google social state, and eth_requestAccounts-safe wallet signing.",
      },
      {
        name: "AuthModal.tsx & GoogleSignInButton.tsx",
        path: "frontend/src/components/AuthModal.tsx",
        role: "2-step onboarding modal (Google Identity Services -> MetaMask wallet binding) and returning dual login.",
      },
      {
        name: "Projects Wizard (projects/page.tsx)",
        path: "frontend/src/app/projects/page.tsx",
        role: "Horizontal sliding project+feature wizard, mandatory DAOTreasury deposit before creation, and deletion requests.",
      },
      {
        name: "Project Details (projects/[id]/page.tsx)",
        path: "frontend/src/app/projects/[id]/page.tsx",
        role: "Selection rounds, feature escrow funding, and Admin cancellation settlement controls.",
      },
      {
        name: "Contributions Pipeline (contributions/page.tsx)",
        path: "frontend/src/app/contributions/page.tsx",
        role: "Builder timelines, PR submission, Admin commit-proof verification, cooldown countdown, mutual release, and dispute escalation.",
      },
      {
        name: "Disputes & Arbitration (disputes/page.tsx)",
        path: "frontend/src/app/disputes/page.tsx",
        role: "Active/resolved dispute queue, side-by-side claims, counter-responses, and Arbitrator settlement/slash actions.",
      },
      {
        name: "Treasury Vault (treasury/page.tsx)",
        path: "frontend/src/app/treasury/page.tsx",
        role: "Live DAOTreasury ETH balance, locked feature escrows, and settled bounty ledger.",
      },
    ],
  },
  {
    category: "Backend API (Rust · Axum · SQLx · PostgreSQL)",
    badge: "Rust",
    items: [
      {
        name: "main.rs & state.rs",
        path: "backend/crates/api/src/main.rs",
        role: "Axum router, AppState, and PostgreSQL-backed auth_sessions & social_sessions persistence.",
      },
      {
        name: "routes/auth.rs",
        path: "backend/crates/api/src/routes/auth.rs",
        role: "Verifies Google ID tokens via oauth2.googleapis.com/tokeninfo, enforces Google-first onboarding, and handles wallet recovery.",
      },
      {
        name: "routes/projects.rs",
        path: "backend/crates/api/src/routes/projects.rs",
        role: "Project creation, Admin moderation, deletion lock (409 when builders are active), and deletion request resolution.",
      },
      {
        name: "routes/features.rs",
        path: "backend/crates/api/src/routes/features.rs",
        role: "Auto-REP calculation, builder selection, PR submission, Admin PR verification, cooldown enforcement, and mutual instant release.",
      },
      {
        name: "routes/disputes.rs",
        path: "backend/crates/api/src/routes/disputes.rs",
        role: "Dispute escalation, counter-responses, and Arbitrator rulings (builder_won, owner_won, revision_ordered).",
      },
      {
        name: "Migrations (20240105000000_feature_escrow.sql)",
        path: "backend/migrations/20240105000000_feature_escrow.sql",
        role: "Schema for feature escrows, auth_sessions, social_sessions, cooldowns, PR proofs, disputes, and deletion requests.",
      },
    ],
  },
  {
    category: "Smart Contracts (Solidity · Hardhat · EVM)",
    badge: "Solidity 0.8.24",
    items: [
      {
        name: "ProjectProofTree.sol",
        path: "contracts/src/projects/ProjectProofTree.sol",
        role: "On-chain tree of proof linking Project Root -> Owner -> Feature IDs -> Approved Workers -> Admin-verified PR commit SHAs & timestamps.",
      },
      {
        name: "DAOTreasury.sol",
        path: "contracts/src/treasury/DAOTreasury.sol",
        role: "Holds pre-funded feature bounty ETH with 48h cooldowns, mutual instant release, automated cancellation settlement, and atomic dispute rulings.",
      },
      {
        name: "ReputationToken.sol",
        path: "contracts/src/tokens/ReputationToken.sol",
        role: "ERC-5192 non-transferable Soulbound REP token representing verified contributor merit.",
      },
      {
        name: "ContributionRegistry.sol & ContributionVerifier.sol",
        path: "contracts/src/contributions/ContributionRegistry.sol",
        role: "Anchors on-chain contribution evidence hashes and proof transactions for verified PRs.",
      },
      {
        name: "DisputeManager.sol & MembershipRegistry.sol",
        path: "contracts/src/disputes/DisputeManager.sol",
        role: "On-chain dispute registry, active member status, and protocol roles (ADMIN, REVIEWER, ARBITRATOR).",
      },
      {
        name: "Hardhat Escrow & Proof Tree Tests",
        path: "contracts/test/hardhat/ProjectProofTreeAndSettlement.test.ts",
        role: "Automated Hardhat tests verifying ProjectProofTree, 48h cooldowns, mutual instant release, batch cancellation, and Split50_50 dispute rulings.",
      },
    ],
  },
];

interface SequenceStep {
  from: number; // 0..3 actor index
  to: number;
  label: string;
  note: string;
  tone?: "indigo" | "emerald" | "amber" | "rose";
}

interface SequenceScenario {
  id: string;
  title: string;
  perspective: string;
  summary: string;
  actors: string[];
  steps: SequenceStep[];
}

const SCENARIOS: SequenceScenario[] = [
  {
    id: "happy_path",
    title: "1. Happy Path: Escrow → PR Proof → Mutual Instant Release",
    perspective: "Owner + Builder + Admin",
    summary:
      "Full end-to-end delivery where the Owner pre-funds escrow, Builder delivers PR, Admin locks commit proof, and both parties agree to release funds immediately without waiting 48h.",
    actors: ["Project Owner", "Builder", "Admin / API", "DAOTreasury (EVM)"],
    steps: [
      {
        from: 0,
        to: 3,
        label: "fundFeatureBounty() + registerProjectRoot()",
        note: "Owner deposits ETH in DAOTreasury & anchors Project Root on ProjectProofTree.",
        tone: "indigo",
      },
      {
        from: 0,
        to: 2,
        label: "POST /projects + /features (escrow_funded=true)",
        note: "Project enters pending_approval; Admin approves & publishes.",
        tone: "indigo",
      },
      {
        from: 1,
        to: 2,
        label: "POST /features/:id/apply",
        note: "Builder applies with pitch and REP snapshot.",
        tone: "indigo",
      },
      {
        from: 0,
        to: 2,
        label: "POST /features/:id/select + assignWorker()",
        note: "Owner selects Builder; links worker on ProjectProofTree & starts due_at.",
        tone: "emerald",
      },
      {
        from: 1,
        to: 2,
        label: "POST /features/:id/submit (pr_url, commit_sha)",
        note: "PR reaches Admin first (NOT Owner) to prevent history tampering.",
        tone: "amber",
      },
      {
        from: 2,
        to: 3,
        label: "verifyAndLockPRProof() + startFeatureCooldown()",
        note: "Admin locks commit SHA & timestamp on ProjectProofTree; starts 48h cooldown.",
        tone: "emerald",
      },
      {
        from: 1,
        to: 3,
        label: "agreeInstantRelease() + POST /agree-release",
        note: "Builder agrees on-chain & off-chain to instant settlement.",
        tone: "indigo",
      },
      {
        from: 0,
        to: 3,
        label: "agreeInstantRelease() + settleFeatureBounty()",
        note: "Both agreed! DAOTreasury bypasses 48h cooldown and settles ETH + REP.",
        tone: "emerald",
      },
    ],
  },
  {
    id: "dispute",
    title: "2. Owner Challenge & Arbitrator Dispute Resolution",
    perspective: "Dispute & Arbitration",
    summary:
      "When Owner and Builder disagree after Admin PR verification, either party escalates to /disputes. Arbitrator reviews locked commit proof and rules for Builder, Owner, or Revision.",
    actors: ["Project Owner", "Builder", "Arbitrator / Admin", "DAOTreasury (EVM)"],
    steps: [
      {
        from: 0,
        to: 1,
        label: "POST /features/:id/challenge (reason)",
        note: "Owner requests changes; Builder sees complaint on /contributions.",
        tone: "amber",
      },
      {
        from: 1,
        to: 2,
        label: "POST /api/disputes (Escalate)",
        note: "Builder (or Owner) escalates; feature status becomes 'disputed'.",
        tone: "rose",
      },
      {
        from: 0,
        to: 2,
        label: "POST /api/disputes/:id/respond",
        note: "Opposing party submits counter-evidence alongside locked commit SHA.",
        tone: "indigo",
      },
      {
        from: 2,
        to: 3,
        label: "settleFeatureDispute(featureKey, builder, BuilderWon)",
        note: "If Builder met spec, Arbitrator atomically settles ETH & marks Settled.",
        tone: "emerald",
      },
      {
        from: 2,
        to: 3,
        label: "settleFeatureDispute(featureKey, builder, OwnerWon)",
        note: "If Builder failed delivery, ETH refunds to Owner & Builder is slashed.",
        tone: "rose",
      },
    ],
  },
  {
    id: "deletion_lock",
    title: "3. Project Deletion Lock (Anti-Rug Protection)",
    perspective: "Owner Cancellation vs Active Builders",
    summary:
      "Prevents an Owner from deleting a project mid-work to strand builders. Direct DELETE returns 409 Conflict; Admin must settle or refund every active feature first.",
    actors: ["Project Owner", "Builder", "Admin", "DAOTreasury (EVM)"],
    steps: [
      {
        from: 0,
        to: 2,
        label: "DELETE /api/projects/:id",
        note: "Blocked with 409 CONFLICT if any feature is in_progress / submitted.",
        tone: "rose",
      },
      {
        from: 0,
        to: 2,
        label: "POST /projects/:id/request-deletion",
        note: "Freezes open features & moves project to 'deletion_requested'.",
        tone: "amber",
      },
      {
        from: 2,
        to: 3,
        label: "autoSettleCancelledFeatures(featureIds[])",
        note: "Rule A: Verified PR -> 100% Builder; Rule B: Mid-work -> 25% kill-fee; Rule C: Open -> 100% Owner.",
        tone: "emerald",
      },
      {
        from: 2,
        to: 0,
        label: "POST /resolve-deletion (approve_archive)",
        note: "Once 0 active features remain, project is safely archived.",
        tone: "emerald",
      },
    ],
  },
  {
    id: "onboarding",
    title: "4. Google-First Onboarding & Lost Wallet Recovery",
    perspective: "Identity & Security",
    summary:
      "First-time users must verify via Google OAuth before binding MetaMask (blocking sybil wallet spam). Returning users can log in via either Google or Wallet, and recover lost wallets.",
    actors: ["User Browser", "Google OAuth", "MeritDAO API", "PostgreSQL"],
    steps: [
      {
        from: 0,
        to: 2,
        label: "POST /api/auth/verify (unlinked wallet)",
        note: "Rejected with 403 FORBIDDEN — must sign in with Google first.",
        tone: "rose",
      },
      {
        from: 0,
        to: 1,
        label: "Google Identity Services Sign-In",
        note: "User authenticates with Google and receives signed ID token.",
        tone: "indigo",
      },
      {
        from: 2,
        to: 1,
        label: "GET oauth2.googleapis.com/tokeninfo",
        note: "Backend verifies aud + email_verified and extracts immutable sub.",
        tone: "emerald",
      },
      {
        from: 0,
        to: 2,
        label: "POST /api/auth/bind-wallet (signed msg)",
        note: "Links wallet to google:<sub> and persists auth_sessions token.",
        tone: "emerald",
      },
      {
        from: 0,
        to: 3,
        label: "POST /api/auth/recover-wallet (new wallet)",
        note: "Re-verifying Google migrates REP, history & role to a new wallet.",
        tone: "amber",
      },
    ],
  },
];

const TONE_CLASSES: Record<string, string> = {
  indigo: "bg-indigo-50 border-indigo-200 text-indigo-950",
  emerald: "bg-emerald-50 border-emerald-200 text-emerald-950",
  amber: "bg-amber-50 border-amber-200 text-amber-950",
  rose: "bg-rose-50 border-rose-200 text-rose-950",
};

export default function ArchitecturePage() {
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [selectedScenarioId, setSelectedScenarioId] = useState(SCENARIOS[0].id);
  const [simStep, setSimStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [flowNodeIdx, setFlowNodeIdx] = useState(0);
  const [isFlowPlaying, setIsFlowPlaying] = useState(true);

  const activeChapter = CHAPTERS[activeChapterIdx];
  const activeScenario =
    SCENARIOS.find((s) => s.id === selectedScenarioId) ?? SCENARIOS[0];

  useEffect(() => {
    if (activeChapter.id !== "codebase" || !isFlowPlaying) return;
    const timer = setInterval(() => {
      setFlowNodeIdx((prev) => (prev >= 3 ? 0 : prev + 1));
    }, 1600);
    return () => clearInterval(timer);
  }, [activeChapter.id, isFlowPlaying]);

  useEffect(() => {
    if (activeChapter.id !== "sequences" || !isPlaying) return;
    const timer = setInterval(() => {
      setSimStep((prev) =>
        prev >= activeScenario.steps.length - 1 ? 0 : prev + 1
      );
    }, 1500);
    return () => clearInterval(timer);
  }, [activeChapter.id, isPlaying, activeScenario.steps.length]);

  function handleSelectScenario(id: string) {
    setSelectedScenarioId(id);
    setSimStep(0);
    setIsPlaying(true);
  }

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="border-b border-stone-200/80 pb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-900 text-xs font-medium">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Protocol Architecture Book</span>
          </div>
          <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-stone-900">
            MeritDAO Architecture
          </h1>
          <p className="text-base text-stone-600">
            Chapter-by-chapter documentation of the protocol, codebase responsibilities linked to GitHub, and simulated sequence diagrams.
          </p>
        </div>

        <a
          href="https://github.com/bharathkumaracharips/MeritDAO"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-medium transition self-start sm:self-auto"
        >
          <GitBranch className="w-3.5 h-3.5 text-indigo-800" />
          <span>View GitHub Repo</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Book Layout: Left Sidebar + Right Chapter Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Sidebar: Chapters */}
        <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-24 rounded-3xl bg-white border border-stone-200/80 p-4 shadow-editorial space-y-1.5">
          <div className="px-3 py-2 text-[11px] font-mono uppercase tracking-wider text-stone-400">
            Chapters
          </div>
          {CHAPTERS.map((ch, idx) => {
            const isActive = idx === activeChapterIdx;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setActiveChapterIdx(idx)}
                className={`w-full text-left px-3.5 py-3 rounded-2xl transition flex items-start gap-3 ${
                  isActive
                    ? "bg-indigo-900 text-white shadow-sm"
                    : "hover:bg-stone-50 text-stone-700"
                }`}
              >
                <span
                  className={`font-mono text-xs mt-0.5 shrink-0 ${
                    isActive ? "text-indigo-200" : "text-stone-400"
                  }`}
                >
                  {ch.number}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{ch.title}</div>
                  <div
                    className={`text-[11px] truncate ${
                      isActive ? "text-indigo-100/80" : "text-stone-400"
                    }`}
                  >
                    {ch.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Main Chapter Content */}
        <main className="lg:col-span-8 xl:col-span-9 rounded-3xl bg-white border border-stone-200/80 ring-1 ring-black/[0.03] p-7 sm:p-10 shadow-editorial space-y-8">
          <div className="border-b border-stone-100 pb-6 space-y-2">
            <span className="text-xs font-mono uppercase tracking-widest text-indigo-800">
              Chapter {activeChapter.number}
            </span>
            <h2 className="font-editorial text-3xl sm:text-4xl font-bold text-stone-900">
              {activeChapter.title}
            </h2>
            <p className="text-sm text-stone-500">{activeChapter.subtitle}</p>
          </div>

          {/* CHAPTER 01 */}
          {activeChapter.id === "vision" && (
            <div className="space-y-6 text-sm text-stone-700 leading-relaxed">
              <p>
                Traditional DAOs tie influence to transferable tokens—meaning anyone can buy voting power without shipping code.{" "}
                <strong>MeritDAO</strong> separates <em>financial bounties</em> (ETH) from <em>earned reputation</em> (non-transferable ERC-5192 Soulbound REP).
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 p-5 space-y-1.5">
                  <div className="font-semibold text-stone-900">Automated REP</div>
                  <p className="text-xs text-stone-600">
                    Project owners set ETH bounty caps, never REP. Difficulty tiers (Easy +150, Medium +400, Hard +850, Critical +1,500) deterministically award or slash REP.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 p-5 space-y-1.5">
                  <div className="font-semibold text-stone-900">Pre-Funded Escrows</div>
                  <p className="text-xs text-stone-600">
                    Every feature bounty is locked into <code className="font-mono">DAOTreasury</code> at project creation so builders are guaranteed payout upon delivery.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 p-5 space-y-1.5">
                  <div className="font-semibold text-stone-900">Neutral Arbitration</div>
                  <p className="text-xs text-stone-600">
                    Admin PR proofs, 48h cooldowns, mutual instant release, and Arbitrator disputes protect both owners and builders.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CHAPTER 02 */}
          {activeChapter.id === "identity" && (
            <div className="space-y-6 text-sm text-stone-700 leading-relaxed">
              <p>
                To prevent sybil attacks where banned or slashed builders spin up fresh MetaMask wallets, MeritDAO enforces{" "}
                <strong>Google OAuth-first onboarding</strong>.
              </p>
              <ul className="space-y-3 list-disc pl-5">
                <li>
                  <strong>First-Time Users:</strong> Attempting to sign in with an unlinked wallet (<code className="font-mono">POST /api/auth/verify</code>) returns <code className="font-mono">403 FORBIDDEN</code>. Users sign in with Google Identity Services first, then bind their MetaMask wallet (<code className="font-mono">POST /api/auth/bind-wallet</code>).
                </li>
                <li>
                  <strong>Returning Users:</strong> Once linked, users can log in with <em>either</em> Google or MetaMask. Sessions persist in PostgreSQL (<code className="font-mono">auth_sessions</code> &amp; <code className="font-mono">social_sessions</code>) so page reloads never re-prompt signatures.
                </li>
                <li>
                  <strong>Lost Wallet Recovery:</strong> On <code className="font-mono">/profile</code>, a user can re-verify their Google account and migrate their REP, role, and contribution history to a new wallet (<code className="font-mono">POST /api/auth/recover-wallet</code>).
                </li>
              </ul>
            </div>
          )}

          {/* CHAPTER 03 */}
          {activeChapter.id === "projects" && (
            <div className="space-y-6 text-sm text-stone-700 leading-relaxed">
              <p>
                Project creation uses a horizontal multi-step wizard on <code className="font-mono">/projects</code>: Project Brief → Feature Bounties → Review &amp; Deposit.
              </p>
              <div className="space-y-3">
                <div className="rounded-2xl bg-indigo-50/60 border border-indigo-200/70 p-4">
                  <div className="font-semibold text-indigo-950 flex items-center gap-2">
                    <Lock className="w-4 h-4" />
                    Mandatory Escrow Before Listing
                  </div>
                  <p className="text-xs text-indigo-900/90 mt-1">
                    Before the project is saved, MetaMask executes <code className="font-mono">DAOTreasury.fundFeatureBounty(keccak256(featureId))</code> for each feature. No deposit = no project listing.
                  </p>
                </div>
                <div className="rounded-2xl bg-orange-50/70 border border-orange-200/80 p-4">
                  <div className="font-semibold text-orange-950 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" />
                    Anti-Rug Deletion Protection
                  </div>
                  <p className="text-xs text-orange-900 mt-1">
                    If any feature has an active builder (<code className="font-mono">in_progress</code>, <code className="font-mono">submitted</code>, <code className="font-mono">admin_verified</code>, <code className="font-mono">challenged</code>, <code className="font-mono">disputed</code>), direct deletion is blocked (<code className="font-mono">409 Conflict</code>). Owners must submit a deletion request so Admin can pay completed work or refund without slashing builder REP.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CHAPTER 04 */}
          {activeChapter.id === "delivery" && (
            <div className="space-y-6 text-sm text-stone-700 leading-relaxed">
              <p>
                Builders browse Admin-published projects and apply in selection rounds. Applications display each applicant&apos;s decayed REP snapshot so owners can select the best contributor.
              </p>
              <ol className="space-y-3 list-decimal pl-5">
                <li>
                  <strong>Timeline Starts on Selection:</strong> Selecting a builder sets <code className="font-mono">assigned_at</code> and <code className="font-mono">due_at = NOW() + deadline_days</code>, visible with a live countdown on <code className="font-mono">/contributions</code>.
                </li>
                <li>
                  <strong>PR Reaches Admin First:</strong> When the builder submits their PR URL &amp; commit SHA, it goes to the <strong>Admin PR Verification Queue</strong>—<em>not</em> directly to the owner—so commit history cannot be altered or disputed later.
                </li>
                <li>
                  <strong>On-Chain Proof Lock:</strong> Admin verifies the PR is genuine, records <code className="font-mono">pr_commit_sha</code> + <code className="font-mono">onchain_proof_tx</code>, and forwards it to the Project Owner.
                </li>
              </ol>
            </div>
          )}

          {/* CHAPTER 05 */}
          {activeChapter.id === "disputes" && (
            <div className="space-y-6 text-sm text-stone-700 leading-relaxed">
              <p>
                Once Admin verifies a PR, a <strong>48-hour cooldown</strong> begins to protect both parties:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-5 space-y-1.5">
                  <div className="font-semibold text-emerald-950">Mutual Instant Release</div>
                  <p className="text-xs text-emerald-900">
                    If both Builder (<code className="font-mono">builder_approved_release</code>) and Owner (<code className="font-mono">owner_approved_release</code>) agree on the deliverable, they unlock <strong>Force Release Funds Now</strong> immediately without waiting 48 hours.
                  </p>
                </div>
                <div className="rounded-2xl bg-rose-50/70 border border-rose-200/80 p-5 space-y-1.5">
                  <div className="font-semibold text-rose-950 flex items-center gap-1.5">
                    <Scale className="w-4 h-4" />
                    Challenges &amp; Arbitration
                  </div>
                  <p className="text-xs text-rose-900">
                    Owners can challenge for changes, or either party can escalate to <code className="font-mono">/disputes</code>. Arbitrators review the locked commit proof and rule <code className="font-mono">builder_won</code>, <code className="font-mono">owner_won</code>, or <code className="font-mono">revision_ordered</code>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CHAPTER 06: Flow Diagram + Categorized Codebase Map with GitHub Links */}
          {activeChapter.id === "codebase" && (
            <div className="space-y-8">
              {/* Interactive & Animated Architecture Flow Diagram */}
              {(() => {
                const flowNodes = [
                  {
                    title: "Frontend",
                    subtitle: "Next.js 16 + Wagmi + Google OAuth",
                    detail:
                      "Users authenticate via Google Identity Services, sign wallet challenges via MetaMask (viem), and deposit ETH escrows before submitting projects.",
                    link: `${GITHUB_BASE}/frontend/src/components/AuthProvider.tsx`,
                    icon: Layers,
                    color: "text-indigo-800",
                  },
                  {
                    title: "Rust API",
                    subtitle: "Axum REST + Auth + Cooldowns",
                    detail:
                      "Verifies Google ID tokens & ECDSA signatures, enforces deletion locks (409), manages 48h cooldowns, mutual instant release, and dispute state.",
                    link: `${GITHUB_BASE}/backend/crates/api/src/main.rs`,
                    icon: Cpu,
                    color: "text-emerald-700",
                  },
                  {
                    title: "PostgreSQL",
                    subtitle: "Members, Projects, Features, Sessions",
                    detail:
                      "Persists auth_sessions, social_sessions, projects, project_features (with commit SHAs & cooldown timestamps), and disputes.",
                    link: `${GITHUB_BASE}/backend/migrations/20240105000000_feature_escrow.sql`,
                    icon: Database,
                    color: "text-amber-700",
                  },
                  {
                    title: "EVM Contracts",
                    subtitle: "DAOTreasury, ERC-5192 REP, Disputes",
                    detail:
                      "Locks pre-funded ETH escrows in DAOTreasury, anchors PR proofs in ContributionRegistry, and executes instant settlement or refunds.",
                    link: `${GITHUB_BASE}/contracts/src/treasury/DAOTreasury.sol`,
                    icon: Code2,
                    color: "text-indigo-900",
                  },
                ];
                const currentFlow = flowNodes[flowNodeIdx];

                return (
                  <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-indigo-900 font-semibold">
                        <Workflow className="w-4 h-4" />
                        <span>Interactive System Architecture Flow</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsFlowPlaying((p) => !p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-900 text-white text-[11px] font-medium transition"
                      >
                        {isFlowPlaying ? (
                          <>
                            <Pause className="w-3 h-3" />
                            <span>Pause Flow</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" />
                            <span>Animate Flow</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
                      {flowNodes.map((node, idx) => {
                        const Icon = node.icon;
                        const isActive = flowNodeIdx === idx;
                        const isEdgeActive = flowNodeIdx === idx;
                        return (
                          <div key={node.title} className="flex-1 flex flex-col md:flex-row items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIsFlowPlaying(false);
                                setFlowNodeIdx(idx);
                              }}
                              className={`w-full rounded-2xl border p-4 text-center space-y-1.5 transition-all duration-500 ${
                                isActive
                                  ? "bg-white border-indigo-800 shadow-md ring-4 ring-indigo-900/10 -translate-y-0.5"
                                  : "bg-white/80 border-stone-200 opacity-75 hover:opacity-100"
                              }`}
                            >
                              <div className="relative inline-flex items-center justify-center">
                                {isActive && (
                                  <span className="absolute -top-1 -right-2 w-2 h-2 rounded-full bg-indigo-700 animate-ping" />
                                )}
                                <Icon className={`w-5 h-5 ${node.color}`} />
                              </div>
                              <div className="text-xs font-bold text-stone-900">{node.title}</div>
                              <div className="text-[11px] text-stone-500 leading-snug">
                                {node.subtitle}
                              </div>
                            </button>

                            {idx < flowNodes.length - 1 && (
                              <div className="hidden md:flex items-center shrink-0">
                                <div
                                  className={`w-5 h-[2px] transition-colors duration-500 ${
                                    isEdgeActive ? "bg-indigo-800" : "bg-stone-300"
                                  }`}
                                />
                                <ArrowRight
                                  className={`w-4 h-4 -ml-1 transition-all duration-500 ${
                                    isEdgeActive
                                      ? "text-indigo-900 translate-x-0.5 animate-pulse"
                                      : "text-stone-400"
                                  }`}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Active Layer Detail Drawer */}
                    <div className="rounded-2xl bg-white border border-stone-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-300">
                      <div className="space-y-1">
                        <div className="text-xs font-mono font-semibold text-indigo-900">
                          Layer {flowNodeIdx + 1}/4 &middot; {currentFlow.title}
                        </div>
                        <p className="text-xs text-stone-600 leading-relaxed">
                          {currentFlow.detail}
                        </p>
                      </div>
                      <a
                        href={currentFlow.link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-[11px] font-mono font-medium shrink-0 transition"
                      >
                        <span>Inspect Source</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })()}

              {/* Categorized Codebase Links */}
              <div className="space-y-6">
                {CODEBASE_GROUPS.map((group) => (
                  <div key={group.category} className="space-y-3">
                    <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                      <h3 className="font-editorial text-xl font-bold text-stone-900">
                        {group.category}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 text-indigo-900">
                        {group.badge}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      {group.items.map((item) => (
                        <a
                          key={item.path}
                          href={`${GITHUB_BASE}/${item.path}`}
                          target="_blank"
                          rel="noreferrer"
                          className="group rounded-2xl bg-[#f7f6f2] hover:bg-indigo-50/60 border border-stone-200/80 hover:border-indigo-300 px-4 py-3.5 flex items-start justify-between gap-4 transition"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="text-xs font-mono font-semibold text-indigo-950 group-hover:text-indigo-800 flex items-center gap-1.5">
                              <span>{item.name}</span>
                              <span className="text-stone-400 font-normal truncate hidden sm:inline">
                                ({item.path})
                              </span>
                            </div>
                            <p className="text-xs text-stone-600">{item.role}</p>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-indigo-900 shrink-0 mt-0.5">
                            <span>GitHub</span>
                            <ExternalLink className="w-3 h-3" />
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CHAPTER 07: Simulated Sequence Diagrams */}
          {activeChapter.id === "sequences" && (
            <div className="space-y-6">
              {/* Scenario Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {SCENARIOS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleSelectScenario(sc.id)}
                      className={`px-3.5 py-2 rounded-full text-xs font-medium transition ${
                        selectedScenarioId === sc.id
                          ? "bg-indigo-900 text-white shadow-sm"
                          : "bg-[#f7f6f2] border border-stone-200 text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      {sc.title.split(":")[0]}
                    </button>
                  ))}
                </div>

                {/* Playback Controls */}
                <div className="flex items-center gap-1.5 bg-[#f7f6f2] border border-stone-200/80 p-1 rounded-full">
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-900 text-white text-xs font-medium transition"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setSimStep((s) =>
                        s >= activeScenario.steps.length - 1 ? 0 : s + 1
                      );
                    }}
                    className="px-2.5 py-1.5 rounded-full text-xs font-mono text-stone-700 hover:bg-white transition"
                    title="Next step"
                  >
                    Step &rarr;
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimStep(0);
                      setIsPlaying(true);
                    }}
                    className="p-1.5 rounded-full text-stone-600 hover:bg-white transition"
                    title="Replay"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Active Scenario Header */}
              <div className="rounded-2xl bg-[#f7f6f2] border border-stone-200/80 p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-editorial text-xl font-bold text-stone-900">
                    {activeScenario.title}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-white border border-stone-200 text-stone-600">
                    Step {simStep + 1} / {activeScenario.steps.length}
                  </span>
                </div>
                <p className="text-xs text-stone-600 leading-relaxed">
                  {activeScenario.summary}
                </p>
              </div>

              {/* Animated Visual Sequence Diagram Canvas */}
              <div className="rounded-2xl border border-stone-200/80 bg-white p-6 overflow-x-auto">
                <div className="min-w-[760px] relative">
                  {/* Vertical Lifelines */}
                  <div className="grid grid-cols-4 gap-4 pointer-events-none absolute inset-0 pt-12 pb-2">
                    {[0, 1, 2, 3].map((col) => (
                      <div key={col} className="flex justify-center">
                        <div className="w-[1px] h-full border-l-2 border-dashed border-stone-200" />
                      </div>
                    ))}
                  </div>

                  {/* Actor Headers */}
                  <div className="relative z-10 grid grid-cols-4 gap-4 text-center mb-7">
                    {activeScenario.actors.map((actor, colIdx) => {
                      const current = activeScenario.steps[simStep];
                      const isInvolved =
                        current && (current.from === colIdx || current.to === colIdx);
                      return (
                        <div
                          key={actor}
                          className={`rounded-xl py-2.5 px-3 text-xs font-semibold transition-all duration-300 ${
                            isInvolved
                              ? "bg-indigo-900 text-white shadow-md ring-4 ring-indigo-900/15 scale-[1.03]"
                              : "bg-stone-900/90 text-white/85"
                          }`}
                        >
                          {actor}
                        </div>
                      );
                    })}
                  </div>

                  {/* Sequence Message Rows */}
                  <div className="relative z-10 space-y-5 pb-2">
                    {activeScenario.steps.map((s, idx) => {
                      const leftCol = Math.min(s.from, s.to);
                      const rightCol = Math.max(s.from, s.to);
                      const isRightward = s.to >= s.from;
                      const startPct = leftCol * 25 + 12.5;
                      const endPct = rightCol * 25 + 12.5;
                      const spanPct = Math.max(6, endPct - startPct);
                      const midPct = (startPct + endPct) / 2;
                      const toneClass = TONE_CLASSES[s.tone || "indigo"];
                      const isActive = idx === simStep;
                      const isPast = idx < simStep;

                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setSimStep(idx);
                          }}
                          className={`w-full text-left transition-all duration-500 rounded-2xl py-2 px-1 ${
                            isActive
                              ? "opacity-100 bg-indigo-50/35"
                              : isPast
                                ? "opacity-90 hover:opacity-100"
                                : "opacity-30 hover:opacity-75"
                          }`}
                        >
                          {/* Uncompressed Label centered over arrow midpoint */}
                          <div className="relative h-7 mb-1">
                            <div
                              style={{ left: `${midPct}%` }}
                              className={`absolute -translate-x-1/2 top-0 whitespace-nowrap rounded-full border px-3 py-0.5 text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 transition-all duration-300 ${toneClass} ${
                                isActive ? "ring-4 ring-indigo-900/10 shadow-sm" : ""
                              }`}
                            >
                              {isActive && (
                                <span className="w-2 h-2 rounded-full bg-indigo-700 animate-ping shrink-0" />
                              )}
                              <span>
                                {idx + 1}. {s.label}
                              </span>
                            </div>
                          </div>

                          {/* Exact Lifeline-to-Lifeline Arrow */}
                          <div className="relative h-4 flex items-center">
                            <div
                              style={{
                                marginLeft: `${startPct}%`,
                                width: `${spanPct}%`,
                              }}
                              className="relative flex items-center"
                            >
                              {!isRightward && (
                                <ArrowLeft
                                  className={`w-4 h-4 -ml-1 shrink-0 ${
                                    isActive ? "text-indigo-900 animate-pulse" : "text-stone-500"
                                  }`}
                                />
                              )}
                              <div
                                className={`h-[2px] flex-1 transition-all duration-500 ${
                                  isActive
                                    ? "bg-indigo-900"
                                    : isPast
                                      ? "bg-stone-500"
                                      : "bg-stone-300"
                                }`}
                              />
                              {isRightward && (
                                <ArrowRight
                                  className={`w-4 h-4 -mr-1 shrink-0 ${
                                    isActive ? "text-indigo-900 animate-pulse" : "text-stone-500"
                                  }`}
                                />
                              )}
                            </div>
                          </div>

                          <div
                            className={`text-[11px] text-center mt-1 transition-colors ${
                              isActive ? "text-stone-800 font-medium" : "text-stone-500"
                            }`}
                          >
                            {s.note}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Chapter Footer Navigation */}
          <div className="pt-6 border-t border-stone-100 flex items-center justify-between">
            <button
              type="button"
              disabled={activeChapterIdx === 0}
              onClick={() => setActiveChapterIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 text-xs font-medium text-stone-700 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous Chapter</span>
            </button>

            <button
              type="button"
              disabled={activeChapterIdx === CHAPTERS.length - 1}
              onClick={() =>
                setActiveChapterIdx((i) => Math.min(CHAPTERS.length - 1, i + 1))
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-900 hover:bg-indigo-800 disabled:opacity-40 text-white text-xs font-medium transition"
            >
              <span>Next Chapter</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
