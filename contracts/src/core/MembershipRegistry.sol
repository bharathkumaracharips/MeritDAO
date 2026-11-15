// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {IMembershipRegistry} from "../interfaces/IMembershipRegistry.sol";

/**
 * @title MembershipRegistry
 * @notice Manages DAO member lifecycles, personhood nullifier uniqueness, and wallet recovery.
 */
contract MembershipRegistry is AccessControl, Pausable, IMembershipRegistry, ProtocolEvents {
    // Member mapping: wallet => Member
    mapping(address => ProtocolTypes.Member) private _members;

    // Uniqueness tracking: identityNullifier => wallet address
    mapping(bytes32 => address) private _nullifierToMember;

    // Recovery requests: oldAddress => (newAddress, unlockTimestamp)
    struct RecoveryRequest {
        address newAddress;
        uint256 unlockTimestamp;
        bool exists;
    }
    mapping(address => RecoveryRequest) private _recoveryRequests;

    uint256 public constant RECOVERY_TIMELOCK = 7 days;

    constructor(address admin) {
        if (admin == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
    }

    /**
     * @notice Registers a new DAO member with unique identity nullifier.
     * @param identityNullifier Cryptographic commitment preventing duplicate registrations
     * @param metadataURI Off-chain profile metadata (IPFS)
     */
    function registerMember(
        bytes32 identityNullifier,
        string calldata metadataURI
    ) external whenNotPaused {
        if (identityNullifier == bytes32(0)) revert ProtocolErrors.InvalidIdentityNullifier();
        if (_members[msg.sender].status != ProtocolTypes.MembershipStatus.NonMember) {
            revert ProtocolErrors.MemberAlreadyExists(msg.sender);
        }
        if (_nullifierToMember[identityNullifier] != address(0)) {
            revert ProtocolErrors.IdentityAlreadyRegistered(identityNullifier);
        }

        _members[msg.sender] = ProtocolTypes.Member({
            walletAddress: msg.sender,
            identityNullifier: identityNullifier,
            status: ProtocolTypes.MembershipStatus.Active,
            registeredAt: block.timestamp,
            lastActiveAt: block.timestamp,
            metadataURI: metadataURI
        });

        _nullifierToMember[identityNullifier] = msg.sender;

        emit MemberRegistered(msg.sender, identityNullifier, metadataURI);
        emit MemberStatusChanged(msg.sender, ProtocolTypes.MembershipStatus.NonMember, ProtocolTypes.MembershipStatus.Active);
    }

    /**
     * @notice Fetches member record.
     */
    function getMember(address member) external view returns (ProtocolTypes.Member memory) {
        return _members[member];
    }

    /**
     * @notice Checks if member is active.
     */
    function isMemberActive(address member) external view returns (bool) {
        return _members[member].status == ProtocolTypes.MembershipStatus.Active;
    }

    /**
     * @notice Administrative / Governor update of member status.
     */
    function setMemberStatus(
        address member,
        ProtocolTypes.MembershipStatus newStatus
    ) external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        if (_members[member].status == ProtocolTypes.MembershipStatus.NonMember) {
            revert ProtocolErrors.MemberDoesNotExist(member);
        }
        ProtocolTypes.MembershipStatus previousStatus = _members[member].status;
        _members[member].status = newStatus;
        _members[member].lastActiveAt = block.timestamp;

        emit MemberStatusChanged(member, previousStatus, newStatus);
    }

    /**
     * @notice Initiates wallet recovery for lost or compromised keys.
     */
    function initiateRecovery(address newAddress) external whenNotPaused {
        if (_members[msg.sender].status != ProtocolTypes.MembershipStatus.Active) {
            revert ProtocolErrors.MemberNotActive(msg.sender);
        }
        if (newAddress == address(0) || _members[newAddress].status != ProtocolTypes.MembershipStatus.NonMember) {
            revert ProtocolErrors.MemberAlreadyExists(newAddress);
        }

        uint256 unlock = block.timestamp + RECOVERY_TIMELOCK;
        _recoveryRequests[msg.sender] = RecoveryRequest({
            newAddress: newAddress,
            unlockTimestamp: unlock,
            exists: true
        });

        emit MemberRecoveryInitiated(msg.sender, newAddress, unlock);
    }

    /**
     * @notice Finalizes recovery after timelock elapses.
     */
    function completeRecovery(address oldAddress) external whenNotPaused {
        RecoveryRequest memory req = _recoveryRequests[oldAddress];
        if (!req.exists) revert ProtocolErrors.MemberDoesNotExist(oldAddress);
        if (msg.sender != req.newAddress) revert ProtocolErrors.UnauthorizedRevocation(msg.sender);
        if (block.timestamp < req.unlockTimestamp) {
            revert ProtocolErrors.TimelockDelayNotMet(req.unlockTimestamp);
        }

        ProtocolTypes.Member memory oldMember = _members[oldAddress];
        _members[req.newAddress] = ProtocolTypes.Member({
            walletAddress: req.newAddress,
            identityNullifier: oldMember.identityNullifier,
            status: ProtocolTypes.MembershipStatus.Active,
            registeredAt: oldMember.registeredAt,
            lastActiveAt: block.timestamp,
            metadataURI: oldMember.metadataURI
        });

        _members[oldAddress].status = ProtocolTypes.MembershipStatus.Revoked;
        _nullifierToMember[oldMember.identityNullifier] = req.newAddress;
        delete _recoveryRequests[oldAddress];

        emit MemberRecoveryCompleted(oldAddress, req.newAddress);
    }

    function pause() external onlyRole(ProtocolTypes.PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        _unpause();
    }
}
