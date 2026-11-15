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
 * @notice Vault holding DAO assets, executable solely by GovernanceTimelock.
 */
contract DAOTreasury is AccessControl, ReentrancyGuard, IDAOTreasury, ProtocolEvents {
    using SafeERC20 for IERC20;

    // Proposal tracking to prevent duplicate executions
    mapping(uint256 => bool) public executedProposals;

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
