// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {FixedPointMath} from "../libraries/FixedPointMath.sol";
import {IContributionVerifier, IEAS} from "../interfaces/IContributionVerifier.sol";
import {IContributionRegistry} from "../interfaces/IContributionRegistry.sol";
import {IReputationToken} from "../interfaces/IReputationInterfaces.sol";

/**
 * @title ContributionVerifier
 * @notice Validates EAS attestations, enforces quality/impact bounds, and manages the 48h challenge window.
 */
contract ContributionVerifier is AccessControl, Pausable, IContributionVerifier, ProtocolEvents {
    IContributionRegistry public immutable contributionRegistry;
    IReputationToken public immutable reputationToken;
    IEAS public immutable eas;

    // Challenge window duration (default 2 days)
    uint256 public constant CHALLENGE_WINDOW = 2 days;

    // Trusted attestation schema UID
    bytes32 public trustedSchemaUID;

    constructor(
        address admin,
        address _contributionRegistry,
        address _reputationToken,
        address _eas,
        bytes32 _trustedSchemaUID
    ) {
        if (admin == address(0) || _contributionRegistry == address(0) || _reputationToken == address(0)) {
            revert ProtocolErrors.ZeroAddressNotAllowed();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.REVIEWER_ROLE, admin);

        contributionRegistry = IContributionRegistry(_contributionRegistry);
        reputationToken = IReputationToken(_reputationToken);
        eas = IEAS(_eas);
        trustedSchemaUID = _trustedSchemaUID;
    }

    /**
     * @notice Updates the trusted EAS schema UID.
     */
    function setTrustedSchemaUID(bytes32 _schemaUID) external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        trustedSchemaUID = _schemaUID;
    }

    /**
     * @notice Reviews and approves a contribution, attaching EAS attestation UID and starting challenge window.
     */
    function verifyAndApprove(
        bytes32 contributionId,
        uint256 qualityBps,
        uint256 impactBps,
        bytes32 easUID
    ) external onlyRole(ProtocolTypes.REVIEWER_ROLE) whenNotPaused {
        ProtocolTypes.Contribution memory contribution = contributionRegistry.getContribution(contributionId);
        if (contribution.status != ProtocolTypes.ContributionStatus.Submitted && contribution.status != ProtocolTypes.ContributionStatus.UnderReview) {
            revert ProtocolErrors.InvalidContributionStatus(contributionId);
        }
        if (contribution.contributor == msg.sender) {
            revert ProtocolErrors.ArbitratorConflictOfInterest(msg.sender);
        }

        // Validate EAS attestation if configured
        if (address(eas) != address(0) && easUID != bytes32(0)) {
            bool valid = eas.isAttestationValid(easUID);
            if (!valid) revert ProtocolErrors.InvalidContributionStatus(contributionId);
            IEAS.Attestation memory att = eas.getAttestation(easUID);
            if (trustedSchemaUID != bytes32(0) && att.schema != trustedSchemaUID) {
                revert ProtocolErrors.InvalidContributionStatus(contributionId);
            }
        }

        ProtocolTypes.ContributionCategory memory category = contributionRegistry.getCategory(contribution.categoryId);
        if (qualityBps < category.minQualityBps || qualityBps > category.maxQualityBps) {
            revert ProtocolErrors.InvalidQualityMultiplier(qualityBps, category.minQualityBps, category.maxQualityBps);
        }
        if (impactBps < category.minImpactBps || impactBps > category.maxImpactBps) {
            revert ProtocolErrors.InvalidImpactMultiplier(impactBps, category.minImpactBps, category.maxImpactBps);
        }

        uint256 calculatedRep = FixedPointMath.calculateReputationReward(
            category.baseReward,
            qualityBps,
            impactBps,
            category.maxRewardCap
        );

        contributionRegistry.setReviewDetails(
            contributionId,
            msg.sender,
            qualityBps,
            impactBps,
            calculatedRep,
            easUID
        );

        emit ContributionApproved(contributionId, msg.sender, qualityBps, impactBps, calculatedRep, easUID);
    }

    /**
     * @notice Rejects an invalid or fraudulent contribution.
     */
    function rejectContribution(
        bytes32 contributionId,
        string calldata reason
    ) external onlyRole(ProtocolTypes.REVIEWER_ROLE) whenNotPaused {
        contributionRegistry.updateContributionStatus(contributionId, ProtocolTypes.ContributionStatus.Rejected);
        emit ContributionRejected(contributionId, msg.sender, reason);
    }

    /**
     * @notice Finalizes contribution after 48h challenge window expires and mints reputation.
     */
    function finalizeContribution(bytes32 contributionId) external whenNotPaused {
        ProtocolTypes.Contribution memory contribution = contributionRegistry.getContribution(contributionId);
        if (contribution.status != ProtocolTypes.ContributionStatus.Approved) {
            revert ProtocolErrors.InvalidContributionStatus(contributionId);
        }

        uint256 challengeClosesAt = contribution.reviewTimestamp + CHALLENGE_WINDOW;
        if (block.timestamp < challengeClosesAt) {
            revert ProtocolErrors.ChallengeWindowNotPassed(challengeClosesAt);
        }

        contributionRegistry.updateContributionStatus(contributionId, ProtocolTypes.ContributionStatus.Finalized);
        reputationToken.mint(contribution.contributor, contribution.calculatedReputation, contributionId);

        emit ContributionFinalized(contributionId, contribution.contributor, contribution.calculatedReputation);
    }

    function pause() external onlyRole(ProtocolTypes.PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        _unpause();
    }
}
