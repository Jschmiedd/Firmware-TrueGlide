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

/*
 * Landing assist (TrueGlide).
 *
 * During an automatic landing (GPS Rescue descent and landing), a healthy
 * rangefinder gives the real height above the ground. Below slowAltitudeCm the
 * descent rate is reduced linearly down to minRateCmS at ground level, and the
 * craft is disarmed once the rangefinder reads touchdownCm or less while the
 * vertical speed stays near zero for touchdownTimeDs.
 *
 * Disabled by default. Without a rangefinder, or with an unhealthy or
 * out-of-range reading, the landing is exactly Betaflight's.
 */

#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "common/time.h"
#include "pg/landing_assist.h"

// Pure helpers (unit tested): no sensor access.
// Descent rate (positive, cm/s) for a nominal rate and a height above ground.
float landingAssistRate(const landingAssistConfig_t *config, float nominalCmS, int32_t heightCm, bool healthy);
// On the ground: rangefinder close to the ground and vertical speed near zero.
bool landingAssistOnGround(const landingAssistConfig_t *config, int32_t heightCm, bool healthy, float verticalVelCmS);

// Flight code
void landingAssistReset(void);
float landingAssistDescentRate(float nominalCmS);
bool landingAssistTouchdown(float verticalVelCmS, timeUs_t currentTimeUs);
