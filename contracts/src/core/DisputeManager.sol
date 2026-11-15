// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {IDisputeManager, IReputationToken} from "../interfaces/IReputationInterfaces.sol";
import {IContributionRegistry} from "../interfaces/IContributionRegistry.sol";

/**
 * @title DisputeManager
 * @notice Handles dispute creation, evidence submission, juror voting, and slashing.
 */
contract DisputeManager is AccessControl, ReentrancyGuard, IDisputeManager, ProtocolEvents {
    IContributionRegistry public immutable contributionRegistry;
    IReputationToken public immutable reputationToken;

    uint256 public constant MIN_DISPUTE_STAKE = 0.01 ether;
    uint256 public constant DISPUTE_VOTING_PERIOD = 3 days;

    mapping(bytes32 => ProtocolTypes.Dispute) private _disputes;
    mapping(bytes32 => mapping(address => bool)) public hasVotedOnDispute;

    constructor(
        address admin,
        address _contributionRegistry,
        address _reputationToken
    ) {
        if (admin == address(0) || _contributionRegistry == address(0) || _reputationToken == address(0)) {
            revert ProtocolErrors.ZeroAddressNotAllowed();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ARBITRATOR_ROLE, admin);

        contributionRegistry = IContributionRegistry(_contributionRegistry);
        reputationToken = IReputationToken(_reputationToken);
    }

    /**
     * @notice Initiates a dispute against an approved contribution with mandatory stake.
     */
    function createDispute(
        bytes32 contributionId,
        bytes32 evidenceHash,
        string calldata metadataURI
    ) external payable override nonReentrant returns (bytes32 disputeId) {
        if (msg.value < MIN_DISPUTE_STAKE) {
            revert ProtocolErrors.InsufficientDisputeStake(msg.value, MIN_DISPUTE_STAKE);
        }

        ProtocolTypes.Contribution memory contribution = contributionRegistry.getContribution(contributionId);
        if (contribution.status != ProtocolTypes.ContributionStatus.Approved) {
            revert ProtocolErrors.InvalidContributionStatus(contributionId);
        }

        disputeId = keccak256(abi.encodePacked(contributionId, msg.sender, block.timestamp));
        if (_disputes[disputeId].status != ProtocolTypes.DisputeStatus.None) {
            revert ProtocolErrors.DisputeAlreadyActive(disputeId);
        }

        _disputes[disputeId] = ProtocolTypes.Dispute({
            disputeId: disputeId,
            contributionId: contributionId,
            challenger: msg.sender,
            stakeAmount: msg.value,
            evidenceHash: evidenceHash,
            metadataURI: metadataURI,
            status: ProtocolTypes.DisputeStatus.Active,
            createdAt: block.timestamp,
            votingDeadline: block.timestamp + DISPUTE_VOTING_PERIOD,
            votesUpheld: 0,
            votesDismissed: 0
        });

        contributionRegistry.updateContributionStatus(contributionId, ProtocolTypes.ContributionStatus.Challenged);

        emit DisputeCreated(disputeId, contributionId, msg.sender, msg.value);
        emit ContributionChallenged(contributionId, disputeId, msg.sender);
    }

    /**
     * @notice Arbitrators cast votes to uphold or dismiss the dispute.
     */
    function castDisputeVote(
        bytes32 disputeId,
        bool uphold
    ) external override onlyRole(ProtocolTypes.ARBITRATOR_ROLE) {
        ProtocolTypes.Dispute storage d = _disputes[disputeId];
        if (d.status != ProtocolTypes.DisputeStatus.Active) {
            revert ProtocolErrors.DisputeNotActive(disputeId);
        }
        if (block.timestamp > d.votingDeadline) {
            revert ProtocolErrors.DisputeVotingDeadlinePassed();
        }
        if (hasVotedOnDispute[disputeId][msg.sender]) {
            revert ProtocolErrors.AlreadyVoted(msg.sender);
        }

        hasVotedOnDispute[disputeId][msg.sender] = true;
        if (uphold) {
            d.votesUpheld += 1;
        } else {
            d.votesDismissed += 1;
        }

        emit DisputeVoted(disputeId, msg.sender, uphold);
    }

    /**
     * @notice Finalizes dispute outcome after voting deadline passes.
     */
    function resolveDispute(bytes32 disputeId) external override nonReentrant {
        ProtocolTypes.Dispute storage d = _disputes[disputeId];
        if (d.status != ProtocolTypes.DisputeStatus.Active) {
            revert ProtocolErrors.DisputeNotActive(disputeId);
        }
        if (block.timestamp <= d.votingDeadline) {
            revert ProtocolErrors.VotingPeriodActive();
        }

        if (d.votesUpheld > d.votesDismissed) {
            // Dispute Upheld: Fraud confirmed
            d.status = ProtocolTypes.DisputeStatus.Upheld;
            contributionRegistry.updateContributionStatus(d.contributionId, ProtocolTypes.ContributionStatus.Slashed);

            // Refund challenger stake + reward
            uint256 reward = d.stakeAmount;
            (bool success, ) = payable(d.challenger).call{value: reward}("");
            require(success, "DisputeManager: ETH transfer failed");

            emit DisputeResolved(disputeId, ProtocolTypes.DisputeStatus.Upheld, d.votesUpheld, d.votesDismissed);
        } else {
            // Dispute Dismissed: Challenge invalid
            d.status = ProtocolTypes.DisputeStatus.Dismissed;
            contributionRegistry.updateContributionStatus(d.contributionId, ProtocolTypes.ContributionStatus.Approved);

            // Challenger stake forfeited (retained in protocol)
            emit DisputeResolved(disputeId, ProtocolTypes.DisputeStatus.Dismissed, d.votesUpheld, d.votesDismissed);
        }
    }

    function getDispute(bytes32 disputeId) external view returns (ProtocolTypes.Dispute memory) {
        return _disputes[disputeId];
    }
}
