// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ProtocolTypes} from "../libraries/ProtocolTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";
import {ProtocolEvents} from "../libraries/ProtocolEvents.sol";
import {FixedPointMath} from "../libraries/FixedPointMath.sol";
import {IReputationToken, IReputationDecayManager} from "../interfaces/IReputationInterfaces.sol";

/**
 * @title ReputationDecayManager
 * @notice Enforces deterministic lazy epoch decay on idle reputation.
 */
contract ReputationDecayManager is AccessControl, Pausable, IReputationDecayManager, ProtocolEvents {
    IReputationToken public immutable reputationToken;

    // Default decay rate: 200 bps = 2% per epoch
    uint256 public decayRateBps = 200;

    // Epoch duration: 30 days
    uint256 public constant EPOCH_DURATION = 30 days;

    // Last decay checkpoint timestamp per account
    mapping(address => uint256) public lastDecayTimestamp;

    constructor(address admin, address _reputationToken) {
        if (admin == address(0) || _reputationToken == address(0)) {
            revert ProtocolErrors.ZeroAddressNotAllowed();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.ADMIN_ROLE, admin);
        _grantRole(ProtocolTypes.DECAY_MANAGER_ROLE, admin);
        reputationToken = IReputationToken(_reputationToken);
    }

    /**
     * @notice Updates the decay rate in basis points.
     */
    function setDecayRateBps(uint256 _decayRateBps) external onlyRole(ProtocolTypes.ADMIN_ROLE) {
        require(_decayRateBps <= 1000, "DecayManager: Rate exceeds 10%");
        decayRateBps = _decayRateBps;
    }

    /**
     * @notice Previews the decayed balance without committing state changes.
     */
    function previewDecayedBalance(address member) public view override returns (uint256) {
        uint256 curBalance = reputationToken.balanceOf(member);
        if (curBalance == 0) return 0;

        uint256 lastTime = lastDecayTimestamp[member];
        if (lastTime == 0) {
            return curBalance;
        }

        uint256 timeDelta = block.timestamp - lastTime;
        uint256 epochsElapsed = timeDelta / EPOCH_DURATION;

        if (epochsElapsed == 0) {
            return curBalance;
        }

        return FixedPointMath.calculateDecay(curBalance, decayRateBps, epochsElapsed);
    }

    /**
     * @notice Applies lazy decay to an account, burning the decay delta and resetting the timestamp.
     */
    function applyDecay(address member) external override whenNotPaused returns (uint256 newBalance) {
        uint256 curBalance = reputationToken.balanceOf(member);
        if (curBalance == 0) {
            lastDecayTimestamp[member] = block.timestamp;
            return 0;
        }

        uint256 lastTime = lastDecayTimestamp[member];
        if (lastTime == 0) {
            lastDecayTimestamp[member] = block.timestamp;
            return curBalance;
        }

        uint256 timeDelta = block.timestamp - lastTime;
        uint256 epochsElapsed = timeDelta / EPOCH_DURATION;

        if (epochsElapsed == 0) {
            return curBalance;
        }

        newBalance = FixedPointMath.calculateDecay(curBalance, decayRateBps, epochsElapsed);
        uint256 burnAmount = curBalance - newBalance;

        lastDecayTimestamp[member] = block.timestamp;

        if (burnAmount > 0) {
            reputationToken.burn(member, burnAmount, "Epoch Reputation Decay");
            emit ReputationDecayed(member, curBalance, newBalance, epochsElapsed);
        }

        return newBalance;
    }
}
