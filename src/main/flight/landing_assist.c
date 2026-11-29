/*
 * This file is part of Cleanflight and Betaflight.
 *
 * Cleanflight and Betaflight are free software. You can redistribute
 * this software and/or modify this software under the terms of the
 * GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option)
 * any later version.
 *
 * Cleanflight and Betaflight are distributed in the hope that they
 * will be useful, but WITHOUT ANY WARRANTY; without even the implied
 * warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
 * See the GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this software.
 *
 * If not, see <http://www.gnu.org/licenses/>.
 */

#include <math.h>
#include <stdbool.h>
#include <stdint.h>

#include "platform.h"

#ifdef USE_LANDING_ASSIST

#include "build/debug.h"
#include "common/maths.h"
#include "drivers/time.h"
#include "sensors/rangefinder.h"

#include "landing_assist.h"

// Still on the ground: vertical speed below half of the slowest commanded descent (minRateCmS, 30 cm/s or more),
// so a descent at the commanded rate never counts as still, even with a stuck or false rangefinder reading.
#define LANDING_ASSIST_STILL_FRACTION 0.5f

static timeUs_t onGroundSinceUs;

float landingAssistRate(const landingAssistConfig_t *config, float nominalCmS, int32_t heightCm, bool healthy)
{
    if (!config->enabled || !healthy || heightCm < 0 || nominalCmS <= 0.0f) {
        return nominalCmS;
    }
    const float slow = MAX(1.0f, (float)config->slowAltitudeCm);
    if ((float)heightCm >= slow) {
        return nominalCmS;
    }
    const float minRate = MIN((float)config->minRateCmS, nominalCmS);
    const float rate = minRate + (nominalCmS - minRate) * ((float)heightCm / slow);
    return MIN(rate, nominalCmS);
}

bool landingAssistOnGround(const landingAssistConfig_t *config, int32_t heightCm, bool healthy, float verticalVelCmS)
{
    return config->enabled && healthy && heightCm >= 0 && heightCm <= (int32_t)config->touchdownCm
        && fabsf(verticalVelCmS) < LANDING_ASSIST_STILL_FRACTION * (float)config->minRateCmS;
}

static bool rangefinderReading(int32_t *heightCm)
{
#ifdef USE_RANGEFINDER
    *heightCm = rangefinderGetLatestAltitude();
    return rangefinderIsHealthy();
#else
    *heightCm = -1;
    return false;
#endif
}

void landingAssistReset(void)
{
    onGroundSinceUs = 0;
}

float landingAssistDescentRate(float nominalCmS)
{
    int32_t heightCm;
    const bool healthy = rangefinderReading(&heightCm);
    const float rate = landingAssistRate(landingAssistConfig(), nominalCmS, heightCm, healthy);
    DEBUG_SET(DEBUG_RANGEFINDER, 3, lrintf(rate));
    return rate;
}

bool landingAssistTouchdown(float verticalVelCmS, timeUs_t currentTimeUs)
{
    int32_t heightCm;
    const bool healthy = rangefinderReading(&heightCm);
    if (!landingAssistOnGround(landingAssistConfig(), heightCm, healthy, verticalVelCmS)) {
        onGroundSinceUs = 0;
        return false;
    }
    if (onGroundSinceUs == 0) {
        onGroundSinceUs = currentTimeUs ? currentTimeUs : 1;
        return false;
    }
    return cmpTimeUs(currentTimeUs, onGroundSinceUs) >= (timeDelta_t)((uint32_t)landingAssistConfig()->touchdownTimeDs * 100000u);
}

#endif // USE_LANDING_ASSIST
