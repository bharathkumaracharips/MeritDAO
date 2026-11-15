// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IEAS {
    struct Attestation {
        bytes32 uid;
        bytes32 schema;
        uint256 time;
        uint256 expirationTime;
        uint256 revocationTime;
        bytes32 refUID;
        address recipient;
        address attester;
        bool revocable;
        bytes data;
    }

    function getAttestation(bytes32 uid) external view returns (Attestation memory);
    function isAttestationValid(bytes32 uid) external view returns (bool);
}

interface IContributionVerifier {
    function verifyAndApprove(
        bytes32 contributionId,
        uint256 qualityBps,
        uint256 impactBps,
        bytes32 easUID
    ) external;

    function rejectContribution(bytes32 contributionId, string calldata reason) external;
    function finalizeContribution(bytes32 contributionId) external;
}
