// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";

interface IContributionRegistry {
    function registerCategory(
        bytes32 categoryId,
        string calldata name,
        uint256 baseReward,
        uint256 minQualityBps,
        uint256 maxQualityBps,
        uint256 minImpactBps,
        uint256 maxImpactBps,
        uint256 maxRewardCap
    ) external;

    function submitContribution(
        bytes32 categoryId,
        bytes32 evidenceHash,
        string calldata metadataURI
    ) external returns (bytes32 contributionId);

    function getContribution(bytes32 contributionId) external view returns (ProtocolTypes.Contribution memory);
    function getCategory(bytes32 categoryId) external view returns (ProtocolTypes.ContributionCategory memory);
    function updateContributionStatus(bytes32 contributionId, ProtocolTypes.ContributionStatus newStatus) external;
    function setReviewDetails(
        bytes32 contributionId,
        address reviewer,
        uint256 qualityBps,
        uint256 impactBps,
        uint256 calculatedReputation,
        bytes32 easUID
    ) external;
    function isEvidenceRegistered(bytes32 evidenceHash) external view returns (bool);
}
