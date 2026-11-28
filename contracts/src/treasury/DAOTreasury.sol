// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {IDAOTreasury} from "../interfaces/IReputationInterfaces.sol";
import {ProjectProofTree} from "../projects/ProjectProofTree.sol";

/**
 * @title DAOTreasury
 * @notice Vault holding DAO assets and pre-funded feature bounty escrows with cooldowns, auto-cancellation, and dispute settlement.
 */
contract DAOTreasury is AccessControl, ReentrancyGuard, IDAOTreasury, ProtocolEvents {
    using SafeERC20 for IERC20;

    enum FeatureRuling {
        BuilderWon,
        OwnerWon,
        Split50_50,
        RevisionOrdered
    }

    bytes32 public constant SETTLER_ROLE = keccak256("SETTLER_ROLE");
    uint256 public constant KILL_FEE_BPS = 2500; // 25% compensation for active mid-work cancellation

    ProjectProofTree public proofTree;

    struct FeatureEscrow {
        address owner;
        address builder;
        uint256 amount;
        uint64 cooldownEndsAt;
        bool ownerAgreed;
        bool builderAgreed;
        bool settled;
    }

    // Proposal tracking to prevent duplicate executions
    mapping(uint256 => bool) public executedProposals;

    // Pre-funded feature bounty escrows: keccak256(featureId) => FeatureEscrow
    mapping(bytes32 => FeatureEscrow) public featureEscrows;

    event FeatureBountyFunded(bytes32 indexed featureId, address indexed owner, uint256 amount);
    event FeatureCooldownStarted(bytes32 indexed featureId, address indexed builder, uint64 cooldownEndsAt);
    event InstantReleaseAgreed(bytes32 indexed featureId, address indexed signer);
    event FeatureBountySettled(bytes32 indexed featureId, address indexed recipient, uint256 amount);
    event FeatureBountyRefunded(bytes32 indexed featureId, address indexed owner, uint256 amount);
    event CancellationAutoSettled(bytes32 indexed featureId, address indexed builder, uint256 builderPayout, uint256 ownerRefund);
    event DisputeRulingSettled(bytes32 indexed featureId, FeatureRuling ruling, uint256 builderPayout, uint256 ownerRefund);

    constructor(address timelock) {
        if (timelock == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        _grantRole(DEFAULT_ADMIN_ROLE, timelock);
        _grantRole(ProtocolTypes.ADMIN_ROLE, timelock);
        _grantRole(SETTLER_ROLE, timelock);
    }

    function setProofTree(address _proofTree) external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        proofTree = ProjectProofTree(_proofTree);
    }

    receive() external payable {
        emit TreasuryDeposit(address(0), msg.sender, msg.value);
    }

    function depositETH() external payable override {
        emit TreasuryDeposit(address(0), msg.sender, msg.value);
    }

    function depositToken(address token, uint256 amount) external {
        if (token == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        emit TreasuryDeposit(token, msg.sender, amount);
    }

    /**
     * @notice Project owner deposits feature bounty ETH into treasury escrow in advance.
     */
    function fundFeatureBounty(bytes32 featureId) external payable nonReentrant {
        require(msg.value > 0, "DAOTreasury: Bounty must be > 0");
        FeatureEscrow storage escrow = featureEscrows[featureId];
        require(escrow.amount == 0 && !escrow.settled, "DAOTreasury: Feature already funded");

        featureEscrows[featureId] = FeatureEscrow({
            owner: msg.sender,
            builder: address(0),
            amount: msg.value,
            cooldownEndsAt: 0,
            ownerAgreed: false,
            builderAgreed: false,
            settled: false
        });

        emit FeatureBountyFunded(featureId, msg.sender, msg.value);
    }

    /**
     * @notice Starts post-submission cooldown on-chain for an assigned builder.
     */
    function startFeatureCooldown(
        bytes32 featureId,
        address builder,
        uint64 cooldownSeconds
    ) external {
        if (builder == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        FeatureEscrow storage escrow = featureEscrows[featureId];
        require(escrow.amount > 0 && !escrow.settled, "DAOTreasury: Escrow not active");
        require(
            msg.sender == escrow.owner || hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender),
            "DAOTreasury: Unauthorized"
        );

        escrow.builder = builder;
        escrow.cooldownEndsAt = uint64(block.timestamp) + cooldownSeconds;
        escrow.ownerAgreed = false;
        escrow.builderAgreed = false;

        emit FeatureCooldownStarted(featureId, builder, escrow.cooldownEndsAt);
    }

    /**
     * @notice Allows owner and builder to mutually agree on instant settlement during cooldown.
     */
    function agreeInstantRelease(bytes32 featureId) external {
        FeatureEscrow storage escrow = featureEscrows[featureId];
        require(escrow.amount > 0 && !escrow.settled, "DAOTreasury: Escrow not active");

        if (msg.sender == escrow.owner) {
            escrow.ownerAgreed = true;
        } else if (msg.sender == escrow.builder) {
            escrow.builderAgreed = true;
        } else {
            revert("DAOTreasury: Unauthorized");
        }

        emit InstantReleaseAgreed(featureId, msg.sender);
    }

    /**
     * @notice Instantly settles pre-funded feature bounty ETH to the approved builder.
     *         Enforces cooldown unless both owner and builder agreed or caller is Admin/Arbitrator.
     */
    function settleFeatureBounty(bytes32 featureId, address recipient) external nonReentrant {
        if (recipient == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        FeatureEscrow storage escrow = featureEscrows[featureId];
        require(escrow.amount > 0 && !escrow.settled, "DAOTreasury: Escrow not active");
        require(
            msg.sender == escrow.owner || hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender),
            "DAOTreasury: Unauthorized"
        );

        if (
            escrow.cooldownEndsAt > 0 &&
            block.timestamp < escrow.cooldownEndsAt &&
            !hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender)
        ) {
            require(
                escrow.ownerAgreed && escrow.builderAgreed,
                "DAOTreasury: Cooldown active"
            );
        }

        uint256 payout = escrow.amount;
        escrow.settled = true;

        (bool success, ) = payable(recipient).call{value: payout}("");
        require(success, "DAOTreasury: Instant settlement failed");

        emit FeatureBountySettled(featureId, recipient, payout);
    }

    /**
     * @notice Refunds escrowed feature bounty back to project owner if slashed/cancelled.
     */
    function refundFeatureBounty(bytes32 featureId) external nonReentrant {
        FeatureEscrow storage escrow = featureEscrows[featureId];
        require(escrow.amount > 0 && !escrow.settled, "DAOTreasury: Escrow not active");
        require(
            msg.sender == escrow.owner || hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender),
            "DAOTreasury: Unauthorized"
        );

        uint256 refundAmount = escrow.amount;
        escrow.settled = true;

        (bool success, ) = payable(escrow.owner).call{value: refundAmount}("");
        require(success, "DAOTreasury: Refund failed");

        emit FeatureBountyRefunded(featureId, escrow.owner, refundAmount);
    }

    /**
     * @notice Automated settlement on project deletion/cancellation using predefined deterministic rules:
     *         - Rule A: Verified PR on ProjectProofTree -> 100% payout to builder.
     *         - Rule B: Assigned active builder (unverified PR) -> 25% kill-fee to builder, 75% refund to owner.
     *         - Rule C: Unassigned -> 100% refund to owner.
     */
    function autoSettleCancelledFeatures(
        bytes32[] calldata featureIds
    ) external nonReentrant onlyRole(SETTLER_ROLE) {
        for (uint256 i = 0; i < featureIds.length; i++) {
            bytes32 featureId = featureIds[i];
            FeatureEscrow storage escrow = featureEscrows[featureId];
            if (escrow.amount == 0 || escrow.settled) continue;

            address builder = escrow.builder;
            bool prVerified = false;
            if (address(proofTree) != address(0)) {
                ProjectProofTree.FeatureNode memory node = proofTree.getFeatureNode(featureId);
                if (builder == address(0)) builder = node.worker;
                prVerified = node.prVerified;
            }

            uint256 total = escrow.amount;
            escrow.settled = true;

            uint256 builderPayout = 0;
            uint256 ownerRefund = 0;

            if (prVerified && builder != address(0)) {
                builderPayout = total;
                if (address(proofTree) != address(0)) {
                    proofTree.markFeatureState(featureId, ProjectProofTree.FeatureProofState.Settled);
                }
            } else if (builder != address(0)) {
                builderPayout = (total * KILL_FEE_BPS) / 10_000;
                ownerRefund = total - builderPayout;
                if (address(proofTree) != address(0)) {
                    proofTree.markFeatureState(featureId, ProjectProofTree.FeatureProofState.Refunded);
                }
            } else {
                ownerRefund = total;
                if (address(proofTree) != address(0)) {
                    proofTree.markFeatureState(featureId, ProjectProofTree.FeatureProofState.Refunded);
                }
            }

            if (builderPayout > 0) {
                (bool okB, ) = payable(builder).call{value: builderPayout}("");
                require(okB, "DAOTreasury: Builder payout failed");
            }
            if (ownerRefund > 0) {
                (bool okO, ) = payable(escrow.owner).call{value: ownerRefund}("");
                require(okO, "DAOTreasury: Owner refund failed");
            }

            emit CancellationAutoSettled(featureId, builder, builderPayout, ownerRefund);
        }
    }

    /**
     * @notice Deterministic on-chain dispute ruling settlement.
     */
    function settleFeatureDispute(
        bytes32 featureId,
        address builder,
        FeatureRuling ruling
    ) external nonReentrant onlyRole(SETTLER_ROLE) {
        FeatureEscrow storage escrow = featureEscrows[featureId];
        require(escrow.amount > 0 && !escrow.settled, "DAOTreasury: Escrow not active");

        if (ruling == FeatureRuling.RevisionOrdered) {
            escrow.cooldownEndsAt = uint64(block.timestamp) + 3 days;
            escrow.ownerAgreed = false;
            escrow.builderAgreed = false;
            emit DisputeRulingSettled(featureId, ruling, 0, 0);
            return;
        }

        uint256 total = escrow.amount;
        escrow.settled = true;

        uint256 builderPayout = 0;
        uint256 ownerRefund = 0;

        if (ruling == FeatureRuling.BuilderWon) {
            require(builder != address(0), "DAOTreasury: Builder required");
            builderPayout = total;
            if (address(proofTree) != address(0)) {
                proofTree.markFeatureState(featureId, ProjectProofTree.FeatureProofState.Settled);
            }
        } else if (ruling == FeatureRuling.OwnerWon) {
            ownerRefund = total;
            if (address(proofTree) != address(0)) {
                proofTree.markFeatureState(featureId, ProjectProofTree.FeatureProofState.Slashed);
            }
        } else if (ruling == FeatureRuling.Split50_50) {
            require(builder != address(0), "DAOTreasury: Builder required");
            builderPayout = total / 2;
            ownerRefund = total - builderPayout;
            if (address(proofTree) != address(0)) {
                proofTree.markFeatureState(featureId, ProjectProofTree.FeatureProofState.Settled);
            }
        }

        if (builderPayout > 0) {
            (bool okB, ) = payable(builder).call{value: builderPayout}("");
            require(okB, "DAOTreasury: Builder payout failed");
        }
        if (ownerRefund > 0) {
            (bool okO, ) = payable(escrow.owner).call{value: ownerRefund}("");
            require(okO, "DAOTreasury: Owner refund failed");
        }

        emit DisputeRulingSettled(featureId, ruling, builderPayout, ownerRefund);
    }

    /**
     * @notice Releases treasury funds according to an approved governance proposal.
     */
    function executeDisbursement(
        address token,
        address recipient,
        uint256 amount,
        uint256 proposalId
    ) external override onlyRole(ProtocolTypes.ADMIN_ROLE) nonReentrant {
        if (recipient == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        if (executedProposals[proposalId]) revert ProtocolErrors.UnauthorizedExecution(msg.sender);

        executedProposals[proposalId] = true;

        if (token == address(0)) {
            require(address(this).balance >= amount, "DAOTreasury: Insufficient ETH");
            (bool success, ) = payable(recipient).call{value: amount}("");
            require(success, "DAOTreasury: ETH transfer failed");
        } else {
            require(IERC20(token).balanceOf(address(this)) >= amount, "DAOTreasury: Insufficient token");
            IERC20(token).safeTransfer(recipient, amount);
        }

        emit TreasuryDisbursement(token, recipient, amount, proposalId);
    }
}
