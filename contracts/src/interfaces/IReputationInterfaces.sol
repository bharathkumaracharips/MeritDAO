// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IReputationToken {
    function mint(address to, uint256 amount, bytes32 contributionId) external;
    function burn(address from, uint256 amount, string calldata reason) external;
    function balanceOf(address account) external view returns (uint256);
    function totalSupply() external view returns (uint256);
    function getPastVotes(address account, uint256 timepoint) external view returns (uint256);
    function getPastTotalSupply(uint256 timepoint) external view returns (uint256);
}

interface IReputationEngine {
    function calculateAndDistribute(bytes32 contributionId) external returns (uint256 reputationAmount);
}

interface IReputationDecayManager {
    function applyDecay(address member) external returns (uint256 newBalance);
    function previewDecayedBalance(address member) external view returns (uint256);
}

interface IReputationDelegation {
    function delegate(address delegatee) external;
    function getDelegate(address delegator) external view returns (address);
    function getDelegatedVotingPower(address delegatee) external view returns (uint256);
}

interface IDisputeManager {
    function createDispute(bytes32 contributionId, bytes32 evidenceHash, string calldata metadataURI) external payable returns (bytes32 disputeId);
    function castDisputeVote(bytes32 disputeId, bool uphold) external;
    function resolveDispute(bytes32 disputeId) external;
}

interface IDAOTreasury {
    function depositETH() external payable;
    function executeDisbursement(address token, address recipient, uint256 amount, uint256 proposalId) external;
}
