// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Checkpoints} from "@openzeppelin/contracts/utils/structs/Checkpoints.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {IReputationToken, IReputationDelegation} from "../interfaces/IReputationInterfaces.sol";

/**
 * @title ReputationDelegation
 * @notice Manages non-transitive governance voting power delegation and checkpoints.
 */
contract ReputationDelegation is AccessControl, IReputationDelegation, ProtocolEvents {
    using Checkpoints for Checkpoints.Trace208;

    IReputationToken public immutable reputationToken;

    // Delegator => Delegatee mapping
    mapping(address => address) private _delegates;

    // Checkpoints of delegated voting power per account
    mapping(address => Checkpoints.Trace208) private _delegateCheckpoints;

    constructor(address admin, address _reputationToken) {
        if (admin == address(0) || _reputationToken == address(0)) {
            revert ProtocolErrors.ZeroAddressNotAllowed();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
        reputationToken = IReputationToken(_reputationToken);
    }

    /**
     * @notice Delegates caller's voting weight to a chosen delegatee.
     */
    function delegate(address delegatee) external override {
        if (delegatee == address(0) || delegatee == address(this)) {
            revert ProtocolErrors.InvalidDelegate(delegatee);
        }
        if (delegatee == msg.sender) {
            revert ProtocolErrors.CannotDelegateToSelf();
        }
        // Strict anti-redelegation invariant: if delegatee has delegated out, disallow
        if (_delegates[delegatee] != address(0)) {
            revert ProtocolErrors.RedelegationNotAllowed(delegatee);
        }

        address currentDelegate = _delegates[msg.sender];
        _delegates[msg.sender] = delegatee;

        uint256 delegatorBalance = reputationToken.balanceOf(msg.sender);
        if (delegatorBalance > 0) {
            _moveDelegatedVotes(currentDelegate, delegatee, delegatorBalance);
        }

        emit DelegateChanged(msg.sender, currentDelegate, delegatee);
    }

    /**
     * @notice Revokes delegation, reclaiming direct self-voting power.
     */
    function revokeDelegation() external {
        address currentDelegate = _delegates[msg.sender];
        if (currentDelegate == address(0)) return;

        delete _delegates[msg.sender];
        uint256 delegatorBalance = reputationToken.balanceOf(msg.sender);
        if (delegatorBalance > 0) {
            _moveDelegatedVotes(currentDelegate, address(0), delegatorBalance);
        }

        emit DelegateChanged(msg.sender, currentDelegate, address(0));
    }

    function getDelegate(address delegator) external view override returns (address) {
        return _delegates[delegator];
    }

    function getDelegatedVotingPower(address delegatee) external view override returns (uint256) {
        return _delegateCheckpoints[delegatee].latest();
    }

    function getPastDelegatedVotes(address delegatee, uint256 timepoint) external view returns (uint256) {
        uint48 timepoint48 = SafeCast.toUint48(timepoint);
        return _delegateCheckpoints[delegatee].upperLookup(timepoint48);
    }

    function _moveDelegatedVotes(address from, address to, uint256 amount) internal {
        uint48 timepoint = SafeCast.toUint48(block.number);
        if (from != address(0)) {
            uint256 oldFromWeight = _delegateCheckpoints[from].latest();
            uint256 newFromWeight = oldFromWeight >= amount ? oldFromWeight - amount : 0;
            _delegateCheckpoints[from].push(timepoint, SafeCast.toUint208(newFromWeight));
            emit DelegateVotesChanged(from, oldFromWeight, newFromWeight);
        }
        if (to != address(0)) {
            uint256 oldToWeight = _delegateCheckpoints[to].latest();
            uint256 newToWeight = oldToWeight + amount;
            _delegateCheckpoints[to].push(timepoint, SafeCast.toUint208(newToWeight));
            emit DelegateVotesChanged(to, oldToWeight, newToWeight);
        }
    }
}
