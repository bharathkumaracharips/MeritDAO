// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";

interface IMembershipRegistry {
    function registerMember(bytes32 identityNullifier, string calldata metadataURI) external;
    function getMember(address member) external view returns (ProtocolTypes.Member memory);
    function isMemberActive(address member) external view returns (bool);
    function setMemberStatus(address member, ProtocolTypes.MembershipStatus newStatus) external;
    function initiateRecovery(address newAddress) external;
    function completeRecovery(address oldAddress) external;
}
