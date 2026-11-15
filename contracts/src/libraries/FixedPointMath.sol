// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title FixedPointMath
 * @notice Fixed-point 18-decimal arithmetic library optimized for reputation score calculations and exponential decay.
 */
library FixedPointMath {
    uint256 internal constant WAD = 1e18;
    uint256 internal constant HALF_WAD = 0.5e18;
    uint256 internal constant BPS = 10_000;

    /**
     * @notice Multiplies two WAD numbers with rounding to nearest.
     */
    function wadMul(uint256 x, uint256 y) internal pure returns (uint256) {
        if (x == 0 || y == 0) return 0;
        return (x * y + HALF_WAD) / WAD;
    }

    /**
     * @notice Divides two WAD numbers with rounding to nearest.
     */
    function wadDiv(uint256 x, uint256 y) internal pure returns (uint256) {
        require(y != 0, "FixedPointMath: Zero division");
        if (x == 0) return 0;
        return (x * WAD + (y / 2)) / y;
    }

    /**
     * @notice Computes (x ^ n) in WAD precision using binary exponentiation.
     * @param x The base in WAD (e.g. 0.98 * 1e18)
     * @param n The integer exponent
     */
    function wadPow(uint256 x, uint256 n) internal pure returns (uint256) {
        if (n == 0) return WAD;
        if (x == 0) return 0;

        uint256 z = n % 2 != 0 ? x : WAD;
        for (n /= 2; n != 0; n /= 2) {
            x = wadMul(x, x);
            if (n % 2 != 0) {
                z = wadMul(z, x);
            }
        }
        return z;
    }

    /**
     * @notice Computes reputation reward from base reward and quality/impact basis points.
     * @param baseReward Base category reward in WAD
     * @param qualityBps Reviewer quality multiplier in BPS (e.g., 10_000 = 1.0x)
     * @param impactBps Reviewer impact multiplier in BPS (e.g., 10_000 = 1.0x)
     * @param cap Maximum allowed reward in WAD
     */
    function calculateReputationReward(
        uint256 baseReward,
        uint256 qualityBps,
        uint256 impactBps,
        uint256 cap
    ) internal pure returns (uint256) {
        // raw = baseReward * qualityBps / 10000 * impactBps / 10000
        uint256 step1 = (baseReward * qualityBps) / BPS;
        uint256 rawReward = (step1 * impactBps) / BPS;
        return rawReward > cap ? cap : rawReward;
    }

    /**
     * @notice Calculates decayed reputation lazily given past epochs elapsed.
     * @param currentBalance Current recorded reputation balance
     * @param decayRateBps Decay rate per epoch in BPS (e.g., 200 = 2% per epoch)
     * @param epochsElapsed Number of full epochs since last update
     */
    function calculateDecay(
        uint256 currentBalance,
        uint256 decayRateBps,
        uint256 epochsElapsed
    ) internal pure returns (uint256) {
        if (currentBalance == 0 || epochsElapsed == 0) {
            return currentBalance;
        }
        // Cap decay epochs to prevent overflow in wadPow
        if (epochsElapsed > 100) {
            return 0;
        }

        // 1 epoch factor = (1 - decayRateBps / 10000) * 1e18
        uint256 decayFactorPerEpoch = WAD - ((decayRateBps * WAD) / BPS);
        uint256 aggregateDecayFactor = wadPow(decayFactorPerEpoch, epochsElapsed);

        return wadMul(currentBalance, aggregateDecayFactor);
    }
}
