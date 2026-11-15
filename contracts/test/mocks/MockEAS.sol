// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IEAS} from "../../src/interfaces/IContributionVerifier.sol";

contract MockEAS is IEAS {
    mapping(bytes32 => Attestation) private _attestations;
    mapping(bytes32 => bool) private _validAttestations;

    function setAttestation(bytes32 uid, Attestation memory att, bool isValid) external {
        _attestations[uid] = att;
        _validAttestations[uid] = isValid;
    }

    function getAttestation(bytes32 uid) external view override returns (Attestation memory) {
        return _attestations[uid];
    }

    function isAttestationValid(bytes32 uid) external view override returns (bool) {
        return _validAttestations[uid];
    }
}
