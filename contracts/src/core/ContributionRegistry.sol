// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {IContributionRegistry} from "../interfaces/IContributionRegistry.sol";
import {IMembershipRegistry} from "../interfaces/IMembershipRegistry.sol";

/**
 * @title ContributionRegistry
 * @notice Central registry for contribution submissions, category parameters, and review statuses.
 */
contract ContributionRegistry is AccessControl, Pausable, IContributionRegistry, ProtocolEvents {
    IMembershipRegistry public immutable membershipRegistry;

    // Categories: categoryId => ContributionCategory
    mapping(bytes32 => ProtocolTypes.ContributionCategory) private _categories;

    // Contributions: contributionId => Contribution
    mapping(bytes32 => ProtocolTypes.Contribution) private _contributions;

    // Duplicate evidence prevention: evidenceHash => bool
    mapping(bytes32 => bool) private _registeredEvidence;

    // Contributor cooldown: contributor => categoryId => lastSubmissionTimestamp
    mapping(address => mapping(bytes32 => uint256)) public lastSubmissionTime;
    uint256 public constant SUBMISSION_COOLDOWN = 1 days;

    constructor(address admin, address _membershipRegistry) {
        if (admin == address(0) || _membershipRegistry == address(0)) {
            revert ProtocolErrors.ZeroAddressNotAllowed();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
        membershipRegistry = IMembershipRegistry(_membershipRegistry);
    }

    /**
     * @notice Registers or updates a contribution category.
     */
    function registerCategory(
        bytes32 categoryId,
        string calldata name,
        uint256 baseReward,
        uint256 minQualityBps,
        uint256 maxQualityBps,
        uint256 minImpactBps,
        uint256 maxImpactBps,
        uint256 maxRewardCap
    ) external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        _categories[categoryId] = ProtocolTypes.ContributionCategory({
            id: categoryId,
            name: name,
            baseReward: baseReward,
            minQualityBps: minQualityBps,
            maxQualityBps: maxQualityBps,
            minImpactBps: minImpactBps,
            maxImpactBps: maxImpactBps,
            maxRewardCap: maxRewardCap,
            isActive: true
        });
    }

    /**
     * @notice Submits a verifiable contribution with IPFS metadata and evidence hash.
     */
    function submitContribution(
        bytes32 categoryId,
        bytes32 evidenceHash,
        string calldata metadataURI
    ) external whenNotPaused returns (bytes32 contributionId) {
        if (!membershipRegistry.isMemberActive(msg.sender)) {
            revert ProtocolErrors.MemberNotActive(msg.sender);
        }
        if (!_categories[categoryId].isActive) {
            revert ProtocolErrors.CategoryInactive(categoryId);
        }
        if (_registeredEvidence[evidenceHash]) {
            revert ProtocolErrors.DuplicateEvidence(evidenceHash);
        }

        uint256 lastSubmission = lastSubmissionTime[msg.sender][categoryId];
        if (lastSubmission != 0 && block.timestamp < lastSubmission + SUBMISSION_COOLDOWN) {
            revert ProtocolErrors.SubmissionCooldownActive(msg.sender, lastSubmission + SUBMISSION_COOLDOWN);
        }

        contributionId = keccak256(
            abi.encodePacked(msg.sender, categoryId, evidenceHash, block.timestamp)
        );

        _contributions[contributionId] = ProtocolTypes.Contribution({
            id: contributionId,
            contributor: msg.sender,
            categoryId: categoryId,
            evidenceHash: evidenceHash,
            metadataURI: metadataURI,
            status: ProtocolTypes.ContributionStatus.Submitted,
            submittedAt: block.timestamp,
            reviewTimestamp: 0,
            primaryReviewer: address(0),
            qualityMultiplierBps: 0,
            impactMultiplierBps: 0,
            calculatedReputation: 0,
            easAttestationUID: bytes32(0)
        });

        _registeredEvidence[evidenceHash] = true;
        lastSubmissionTime[msg.sender][categoryId] = block.timestamp;

        emit ContributionSubmitted(contributionId, msg.sender, categoryId, evidenceHash, metadataURI);
    }

    function getContribution(bytes32 contributionId) external view returns (ProtocolTypes.Contribution memory) {
        return _contributions[contributionId];
    }

    function getCategory(bytes32 categoryId) external view returns (ProtocolTypes.ContributionCategory memory) {
        return _categories[categoryId];
    }

    function isEvidenceRegistered(bytes32 evidenceHash) external view returns (bool) {
        return _registeredEvidence[evidenceHash];
    }

    /**
     * @notice Allows authorized verifiers/engine/dispute managers to advance status.
     */
    function updateContributionStatus(
        bytes32 contributionId,
        ProtocolTypes.ContributionStatus newStatus
    ) external onlyRole(ProtocolTypes.REVIEWER_ROLE) {
        if (_contributions[contributionId].status == ProtocolTypes.ContributionStatus.None) {
            revert ProtocolErrors.ContributionNotFound(contributionId);
        }
        _contributions[contributionId].status = newStatus;
    }

    /**
     * @notice Records verified review metrics.
     */
    function setReviewDetails(
        bytes32 contributionId,
        address reviewer,
        uint256 qualityBps,
        uint256 impactBps,
        uint256 calculatedReputation,
        bytes32 easUID
    ) external onlyRole(ProtocolTypes.REVIEWER_ROLE) {
        ProtocolTypes.Contribution storage c = _contributions[contributionId];
        if (c.status == ProtocolTypes.ContributionStatus.None) {
            revert ProtocolErrors.ContributionNotFound(contributionId);
        }
        c.primaryReviewer = reviewer;
        c.qualityMultiplierBps = qualityBps;
        c.impactMultiplierBps = impactBps;
        c.calculatedReputation = calculatedReputation;
        c.easAttestationUID = easUID;
        c.reviewTimestamp = block.timestamp;
        c.status = ProtocolTypes.ContributionStatus.Approved;
    }

    function pause() external onlyRole(ProtocolTypes.PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        _unpause();
    }
}
