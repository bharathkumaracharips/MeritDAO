// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Checkpoints} from "@openzeppelin/contracts/utils/structs/Checkpoints.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {IReputationToken} from "../interfaces/IReputationInterfaces.sol";

/**
 * @title ReputationToken
 * @notice Soulbound non-transferable ERC-5192 reputation token with checkpointed historical voting power.
 */
contract ReputationToken is AccessControl, IReputationToken, ProtocolEvents {
    using Checkpoints for Checkpoints.Trace208;

    string public constant name = "DAO Reputation Token";
    string public constant symbol = "REP";
    uint8 public constant decimals = 18;

    // Checkpoints for voting power and balances
    mapping(address => Checkpoints.Trace208) private _accountCheckpoints;
    Checkpoints.Trace208 private _totalCheckpoints;

    // Direct balance tracking
    mapping(address => uint256) private _balances;
    uint256 private _totalSupply;

    // ERC-5192 Soulbound interface support
    event Locked(uint256 tokenId);
    event Unlocked(uint256 tokenId);

    constructor(address admin) {
        if (admin == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ENGINE_ROLE, admin);
        _grantRole(ProtocolTypes.DECAY_MANAGER_ROLE, admin);
        _grantRole(ProtocolTypes.DISPUTE_MANAGER_ROLE, admin);
    }

    /**
     * @notice Mints soulbound reputation to a contributor upon finalized contribution.
     */
    function mint(
        address to,
        uint256 amount,
        bytes32 contributionId
    ) external onlyRole(ProtocolTypes.ENGINE_ROLE) {
        if (to == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        if (amount == 0) return;

        _balances[to] += amount;
        _totalSupply += amount;

        _accountCheckpoints[to].push(clock(), SafeCast.toUint208(_balances[to]));
        _totalCheckpoints.push(clock(), SafeCast.toUint208(_totalSupply));

        emit ReputationMinted(to, amount, contributionId);
    }

    /**
     * @notice Burns reputation (penalty, slashing, or decay adjustment).
     */
    function burn(
        address from,
        uint256 amount,
        string calldata reason
    ) external {
        if (!hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender) &&
            !hasRole(ProtocolTypes.DECAY_MANAGER_ROLE, msg.sender) &&
            !hasRole(ProtocolTypes.DISPUTE_MANAGER_ROLE, msg.sender)) {
            revert ProtocolErrors.UnauthorizedRevocation(msg.sender);
        }
        if (amount == 0) return;
        uint256 curBalance = _balances[from];
        if (curBalance < amount) {
            revert ProtocolErrors.InsufficientReputationBalance(from, amount, curBalance);
        }

        _balances[from] = curBalance - amount;
        _totalSupply -= amount;

        _accountCheckpoints[from].push(clock(), SafeCast.toUint208(_balances[from]));
        _totalCheckpoints.push(clock(), SafeCast.toUint208(_totalSupply));

        emit ReputationBurned(from, amount, reason);
    }

    function balanceOf(address account) external view override returns (uint256) {
        return _balances[account];
    }

    function totalSupply() external view override returns (uint256) {
        return _totalSupply;
    }

    /**
     * @notice Returns past voting power checkpoint at given timepoint (block number).
     */
    function getPastVotes(address account, uint256 timepoint) external view override returns (uint256) {
        uint48 timepoint48 = SafeCast.toUint48(timepoint);
        return _accountCheckpoints[account].upperLookup(timepoint48);
    }

    /**
     * @notice Returns past total supply checkpoint at given timepoint.
     */
    function getPastTotalSupply(uint256 timepoint) external view override returns (uint256) {
        uint48 timepoint48 = SafeCast.toUint48(timepoint);
        return _totalCheckpoints.upperLookup(timepoint48);
    }

    function clock() public view returns (uint48) {
        return SafeCast.toUint48(block.number);
    }

    // -------------------------------------------------------------
    // Soulbound Invariant Enforcement: All transfers revert
    // -------------------------------------------------------------
    function transfer(address, uint256) external pure returns (bool) {
        revert ProtocolErrors.SoulboundNonTransferable();
    }

    function approve(address, uint256) external pure returns (bool) {
        revert ProtocolErrors.SoulboundNonTransferable();
    }

    function transferFrom(address, address, uint256) external pure returns (bool) {
        revert ProtocolErrors.SoulboundNonTransferable();
    }

    function locked(uint256) external pure returns (bool) {
        return true; // Always locked per ERC-5192
    }
}
