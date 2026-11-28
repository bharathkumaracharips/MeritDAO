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

/**
 * @title DAOTreasury
 * @notice Vault holding DAO assets and pre-funded feature bounty escrows with instant settlement.
 */
contract DAOTreasury is AccessControl, ReentrancyGuard, IDAOTreasury, ProtocolEvents {
    using SafeERC20 for IERC20;

    struct FeatureEscrow {
        address owner;
        uint256 amount;
        bool settled;
    }

    // Proposal tracking to prevent duplicate executions
    mapping(uint256 => bool) public executedProposals;

    // Pre-funded feature bounty escrows: keccak256(featureId) => FeatureEscrow
    mapping(bytes32 => FeatureEscrow) public featureEscrows;

    event FeatureBountyFunded(bytes32 indexed featureId, address indexed owner, uint256 amount);
    event FeatureBountySettled(bytes32 indexed featureId, address indexed recipient, uint256 amount);
    event FeatureBountyRefunded(bytes32 indexed featureId, address indexed owner, uint256 amount);

    constructor(address timelock) {
        if (timelock == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        _grantRole(DEFAULT_ADMIN_ROLE, timelock);
        _grantRole(ProtocolTypes.ADMIN_ROLE, timelock);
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
            amount: msg.value,
            settled: false
        });

        emit FeatureBountyFunded(featureId, msg.sender, msg.value);
    }

    /**
     * @notice Instantly settles pre-funded feature bounty ETH to the approved builder.
     */
    function settleFeatureBounty(bytes32 featureId, address recipient) external nonReentrant {
        if (recipient == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        FeatureEscrow storage escrow = featureEscrows[featureId];
        require(escrow.amount > 0 && !escrow.settled, "DAOTreasury: Escrow not active");
        require(
            msg.sender == escrow.owner || hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender),
            "DAOTreasury: Unauthorized"
        );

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
