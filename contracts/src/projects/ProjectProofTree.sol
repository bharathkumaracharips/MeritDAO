// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

/**
 * @title ProjectProofTree
 * @notice On-chain tree of proof linking Project Root -> Owner -> Feature IDs -> Approved Workers -> Verified PR Commits.
 */
contract ProjectProofTree is AccessControl {
    enum FeatureProofState {
        Open,
        Assigned,
        PRVerified,
        Settled,
        Refunded,
        Slashed
    }

    struct ProjectRoot {
        bytes32 projectId;
        address owner;
        uint64 createdAt;
        bool approved;
        bool cancelled;
        bytes32 rootHash;
        bytes32[] featureIds;
    }

    struct FeatureNode {
        bytes32 projectId;
        address worker;
        uint64 assignedAt;
        string commitSha;
        bytes32 prUrlHash;
        uint64 prVerifiedAt;
        address verifiedBy;
        bool prVerified;
        FeatureProofState state;
    }

    bytes32 public constant SETTLER_ROLE = keccak256("SETTLER_ROLE");

    mapping(bytes32 => ProjectRoot) private _projects;
    mapping(bytes32 => FeatureNode) private _features;

    event ProjectRootCreated(bytes32 indexed projectId, address indexed owner, uint64 timestamp, bytes32 rootHash);
    event ProjectApproved(bytes32 indexed projectId, address indexed admin, bytes32 rootHash);
    event FeatureLinked(bytes32 indexed projectId, bytes32 indexed featureId, bytes32 rootHash);
    event WorkerApproved(bytes32 indexed projectId, bytes32 indexed featureId, address indexed worker, uint64 timestamp, bytes32 rootHash);
    event PRProofVerified(
        bytes32 indexed projectId,
        bytes32 indexed featureId,
        address indexed builder,
        string commitSha,
        bytes32 prUrlHash,
        uint64 timestamp,
        bytes32 rootHash
    );
    event FeatureStateUpdated(bytes32 indexed projectId, bytes32 indexed featureId, FeatureProofState state, bytes32 rootHash);

    constructor(address admin) {
        if (admin == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
        _grantRole(SETTLER_ROLE, admin);
    }

    function registerProjectRoot(
        bytes32 projectId,
        address owner,
        bytes32[] calldata initialFeatureIds
    ) external {
        if (owner == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        require(_projects[projectId].createdAt == 0, "ProjectProofTree: Project exists");

        bytes32 initialHash = keccak256(abi.encode(projectId, owner, block.timestamp));
        ProjectRoot storage root = _projects[projectId];
        root.projectId = projectId;
        root.owner = owner;
        root.createdAt = uint64(block.timestamp);
        root.rootHash = initialHash;

        emit ProjectRootCreated(projectId, owner, root.createdAt, initialHash);

        for (uint256 i = 0; i < initialFeatureIds.length; i++) {
            _linkFeature(projectId, initialFeatureIds[i]);
        }
    }

    function approveProjectRoot(bytes32 projectId) external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        ProjectRoot storage root = _projects[projectId];
        require(root.createdAt > 0, "ProjectProofTree: Project not found");
        root.approved = true;
        root.rootHash = keccak256(abi.encode(root.rootHash, "APPROVED", msg.sender, block.timestamp));
        emit ProjectApproved(projectId, msg.sender, root.rootHash);
    }

    function linkFeature(bytes32 projectId, bytes32 featureId) external {
        ProjectRoot storage root = _projects[projectId];
        require(root.createdAt > 0, "ProjectProofTree: Project not found");
        require(
            msg.sender == root.owner || hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender),
            "ProjectProofTree: Unauthorized"
        );
        _linkFeature(projectId, featureId);
    }

    function assignWorker(bytes32 featureId, address worker) external {
        if (worker == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        FeatureNode storage node = _features[featureId];
        require(node.projectId != bytes32(0), "ProjectProofTree: Feature not found");
        ProjectRoot storage root = _projects[node.projectId];
        require(
            msg.sender == root.owner || hasRole(ProtocolTypes.ADMIN_ROLE, msg.sender),
            "ProjectProofTree: Unauthorized"
        );

        node.worker = worker;
        node.assignedAt = uint64(block.timestamp);
        node.state = FeatureProofState.Assigned;

        root.rootHash = keccak256(abi.encode(root.rootHash, featureId, worker, block.timestamp));
        emit WorkerApproved(node.projectId, featureId, worker, node.assignedAt, root.rootHash);
    }

    function verifyAndLockPRProof(
        bytes32 featureId,
        address builder,
        string calldata commitSha,
        bytes32 prUrlHash
    ) external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        if (builder == address(0)) revert ProtocolErrors.ZeroAddressNotAllowed();
        require(bytes(commitSha).length > 0, "ProjectProofTree: Empty commit");

        FeatureNode storage node = _features[featureId];
        require(node.projectId != bytes32(0), "ProjectProofTree: Feature not found");
        ProjectRoot storage root = _projects[node.projectId];

        if (node.worker == address(0)) {
            node.worker = builder;
            node.assignedAt = uint64(block.timestamp);
        } else {
            require(node.worker == builder, "ProjectProofTree: Builder mismatch");
        }

        node.commitSha = commitSha;
        node.prUrlHash = prUrlHash;
        node.prVerifiedAt = uint64(block.timestamp);
        node.verifiedBy = msg.sender;
        node.prVerified = true;
        node.state = FeatureProofState.PRVerified;

        root.rootHash = keccak256(
            abi.encode(root.rootHash, featureId, builder, commitSha, prUrlHash, block.timestamp)
        );

        emit PRProofVerified(
            node.projectId,
            featureId,
            builder,
            commitSha,
            prUrlHash,
            node.prVerifiedAt,
            root.rootHash
        );
    }

    function markFeatureState(
        bytes32 featureId,
        FeatureProofState nextState
    ) external onlyRole(SETTLER_ROLE) {
        FeatureNode storage node = _features[featureId];
        if (node.projectId == bytes32(0)) return;
        ProjectRoot storage root = _projects[node.projectId];
        node.state = nextState;
        root.rootHash = keccak256(abi.encode(root.rootHash, featureId, uint8(nextState), block.timestamp));
        emit FeatureStateUpdated(node.projectId, featureId, nextState, root.rootHash);
    }

    function isPRVerified(bytes32 featureId) external view returns (bool) {
        return _features[featureId].prVerified;
    }

    function getFeatureNode(bytes32 featureId) external view returns (FeatureNode memory) {
        return _features[featureId];
    }

    function getProjectTree(
        bytes32 projectId
    )
        external
        view
        returns (
            address owner,
            uint64 createdAt,
            bool approved,
            bool cancelled,
            bytes32 rootHash,
            bytes32[] memory featureIds
        )
    {
        ProjectRoot storage root = _projects[projectId];
        return (
            root.owner,
            root.createdAt,
            root.approved,
            root.cancelled,
            root.rootHash,
            root.featureIds
        );
    }

    function getProjectWorkers(
        bytes32 projectId
    ) external view returns (bytes32[] memory featureIds, address[] memory workers) {
        ProjectRoot storage root = _projects[projectId];
        uint256 len = root.featureIds.length;
        featureIds = new bytes32[](len);
        workers = new address[](len);
        for (uint256 i = 0; i < len; i++) {
            bytes32 fid = root.featureIds[i];
            featureIds[i] = fid;
            workers[i] = _features[fid].worker;
        }
    }

    function _linkFeature(bytes32 projectId, bytes32 featureId) internal {
        require(_features[featureId].projectId == bytes32(0), "ProjectProofTree: Feature already linked");
        ProjectRoot storage root = _projects[projectId];
        root.featureIds.push(featureId);
        _features[featureId] = FeatureNode({
            projectId: projectId,
            worker: address(0),
            assignedAt: 0,
            commitSha: "",
            prUrlHash: bytes32(0),
            prVerifiedAt: 0,
            verifiedBy: address(0),
            prVerified: false,
            state: FeatureProofState.Open
        });
        root.rootHash = keccak256(abi.encode(root.rootHash, featureId, block.timestamp));
        emit FeatureLinked(projectId, featureId, root.rootHash);
    }
}
