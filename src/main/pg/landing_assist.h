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

#pragma once

#include <stdint.h>

#include "pg/pg.h"

// TrueGlide : atterrissage assisté par le télémètre (flight/landing_assist.c)
typedef struct landingAssistConfig_s {
    uint8_t enabled;            // 0 = off (Betaflight behaviour), 1 = on when a rangefinder is healthy
    uint16_t slowAltitudeCm;    // cm above ground, the descent slows down below this height
    uint8_t minRateCmS;         // cm/s, descent rate at ground level (30 or more: touchdown needs a speed below half of it)
    uint8_t touchdownCm;        // cm above ground, rangefinder reading that counts as on the ground
    uint8_t touchdownTimeDs;    // deciseconds on the ground, almost still, before disarming
} landingAssistConfig_t;

PG_DECLARE(landingAssistConfig_t, landingAssistConfig);
