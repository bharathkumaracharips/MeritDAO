// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {IReputationToken} from "../interfaces/IReputationInterfaces.sol";
import {ReputationDelegation} from "../core/ReputationDelegation.sol";

/**
 * @title ReputationVotesAdapter
 * @notice Bridges soulbound reputation and delegation into an OpenZeppelin IVotes compliant adapter with voting caps.
 */
contract ReputationVotesAdapter is IVotes {
    IReputationToken public immutable reputationToken;
    ReputationDelegation public immutable delegation;

    // Maximum voting cap percentage in basis points (500 = 5%)
    uint256 public constant MAX_VOTING_CAP_BPS = 500;

    constructor(address _reputationToken, address _delegation) {
        reputationToken = IReputationToken(_reputationToken);
        delegation = ReputationDelegation(_delegation);
    }

    function getVotes(address account) external view override returns (uint256) {
        return _calculateEffectiveVotes(account, block.number);
    }

    function getPastVotes(address account, uint256 timepoint) external view override returns (uint256) {
        return _calculateEffectiveVotes(account, timepoint);
    }

    function getPastTotalSupply(uint256 timepoint) external view override returns (uint256) {
        return reputationToken.getPastTotalSupply(timepoint);
    }

    function delegates(address account) external view override returns (address) {
        return delegation.getDelegate(account);
    }

    function delegate(address delegatee) external override {
        delegation.delegate(delegatee);
    }

    function delegateBySig(
        address,
        uint256,
        uint256,
        uint8,
        bytes32,
        bytes32
    ) external pure override {
        revert("ReputationVotes: signature delegation not supported directly");
    }

    function _calculateEffectiveVotes(address account, uint256 timepoint) internal view returns (uint256) {
        // If account has delegated away their votes, their direct votes are 0
        if (delegation.getDelegate(account) != address(0)) {
            return 0;
        }

        uint256 directVotes = reputationToken.getPastVotes(account, timepoint);
        uint256 delegatedInVotes = delegation.getPastDelegatedVotes(account, timepoint);
        uint256 rawVotes = directVotes + delegatedInVotes;

        uint256 pastTotalSupply = reputationToken.getPastTotalSupply(timepoint);
        if (pastTotalSupply == 0) return 0;

        // Apply 5% cap rule
        uint256 cap = (pastTotalSupply * MAX_VOTING_CAP_BPS) / ProtocolTypes.BPS_DIVISOR;
        return rawVotes > cap ? cap : rawVotes;
    }
}
