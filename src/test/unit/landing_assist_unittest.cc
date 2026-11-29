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

#include <stdbool.h>
#include <stdint.h>
#include <math.h>

extern "C" {
    #include "platform.h"

    #include "build/debug.h"
    #include "common/maths.h"

    #include "pg/pg.h"
    #include "pg/pg_ids.h"
    #include "pg/landing_assist.h"

    #include "flight/landing_assist.h"

    // stubs
    static int32_t stubHeightCm = -1;
    static bool stubHealthy = false;
    static uint32_t stubMillis = 0;
    int32_t rangefinderGetLatestAltitude(void) { return stubHeightCm; }
    bool rangefinderIsHealthy(void) { return stubHealthy; }
    uint32_t millis(void) { return stubMillis; }
    timeUs_t micros(void) { return stubMillis * 1000; }
}

#include "unittest_macros.h"
#include "gtest/gtest.h"

static landingAssistConfig_t config(bool enabled)
{
    landingAssistConfig_t c = {};
    c.enabled = enabled;
    c.slowAltitudeCm = 150;
    c.minRateCmS = 30;
    c.touchdownCm = 10;
    c.touchdownTimeDs = 5;
    return c;
}

TEST(LandingAssistTest, OffKeepsBetaflightRate)
{
    const landingAssistConfig_t c = config(false);
    EXPECT_FLOAT_EQ(150.0f, landingAssistRate(&c, 150.0f, 20, true));
    EXPECT_FALSE(landingAssistOnGround(&c, 5, true, 0.0f));
}

TEST(LandingAssistTest, NoOrBadRangefinderKeepsBetaflightRate)
{
    const landingAssistConfig_t c = config(true);
    EXPECT_FLOAT_EQ(150.0f, landingAssistRate(&c, 150.0f, 20, false));   // unhealthy
    EXPECT_FLOAT_EQ(150.0f, landingAssistRate(&c, 150.0f, -1, true));    // out of range
    EXPECT_FALSE(landingAssistOnGround(&c, -1, true, 0.0f));
    EXPECT_FALSE(landingAssistOnGround(&c, 5, false, 0.0f));
}

TEST(LandingAssistTest, SlowsDownLinearlyNearTheGround)
{
    const landingAssistConfig_t c = config(true);
    EXPECT_FLOAT_EQ(150.0f, landingAssistRate(&c, 150.0f, 400, true));   // above slow altitude
    EXPECT_FLOAT_EQ(150.0f, landingAssistRate(&c, 150.0f, 150, true));
    EXPECT_FLOAT_EQ(90.0f, landingAssistRate(&c, 150.0f, 75, true));     // half way: 30 + 120 / 2
    EXPECT_FLOAT_EQ(30.0f, landingAssistRate(&c, 150.0f, 0, true));      // ground: minimum rate
}

TEST(LandingAssistTest, NeverFasterThanNominal)
{
    const landingAssistConfig_t c = config(true);
    // nominal already slower than the minimum rate: unchanged
    EXPECT_FLOAT_EQ(20.0f, landingAssistRate(&c, 20.0f, 0, true));
    for (int h = 0; h <= 200; h += 10) {
        EXPECT_LE(landingAssistRate(&c, 100.0f, h, true), 100.0f);
    }
}

TEST(LandingAssistTest, OnGroundNeedsCloseAndStill)
{
    const landingAssistConfig_t c = config(true);
    EXPECT_TRUE(landingAssistOnGround(&c, 8, true, 5.0f));
    EXPECT_TRUE(landingAssistOnGround(&c, 8, true, -14.0f));    // below half of the 30 cm/s minimum rate
    EXPECT_FALSE(landingAssistOnGround(&c, 8, true, -15.0f));
    EXPECT_FALSE(landingAssistOnGround(&c, 8, true, -60.0f));   // still descending
    EXPECT_FALSE(landingAssistOnGround(&c, 30, true, 0.0f));    // still in the air
}

TEST(LandingAssistTest, TouchdownAfterTheConfiguredTime)
{
    PG_RESET(landingAssistConfig);
    landingAssistConfigMutable()->enabled = 1;
    landingAssistReset();
    stubHealthy = true;
    stubHeightCm = 8;

    EXPECT_FALSE(landingAssistTouchdown(0.0f, 1000000));
    EXPECT_FALSE(landingAssistTouchdown(0.0f, 1400000));        // 0.4 s
    EXPECT_TRUE(landingAssistTouchdown(0.0f, 1500000));         // 0.5 s

    // a bounce restarts the timer
    landingAssistReset();
    EXPECT_FALSE(landingAssistTouchdown(0.0f, 2000000));
    stubHeightCm = 40;
    EXPECT_FALSE(landingAssistTouchdown(0.0f, 2300000));
    stubHeightCm = 8;
    EXPECT_FALSE(landingAssistTouchdown(0.0f, 2400000));
    EXPECT_FALSE(landingAssistTouchdown(0.0f, 2800000));
    EXPECT_TRUE(landingAssistTouchdown(0.0f, 2900000));
}

TEST(LandingAssistTest, StuckReadingDuringDescentNeverDisarms)
{
    // audit 29/11 : rangefinder stuck at 5 cm (grass, rain, saturated sensor) while the craft still descends at the
    // slowest commanded rate: never counts as on the ground, whatever the time
    PG_RESET(landingAssistConfig);
    landingAssistConfigMutable()->enabled = 1;
    landingAssistReset();
    stubHealthy = true;
    stubHeightCm = 5;
    const float descent = -(float)landingAssistConfig()->minRateCmS;
    for (timeUs_t t = 1000000; t <= 11000000; t += 100000) {
        EXPECT_FALSE(landingAssistTouchdown(descent, t));
    }
    // slowed by the filter to 60 % of the commanded rate: still a descent
    landingAssistReset();
    for (timeUs_t t = 12000000; t <= 22000000; t += 100000) {
        EXPECT_FALSE(landingAssistTouchdown(descent * 0.6f, t));
    }
}

TEST(LandingAssistTest, DefaultsAreOff)
{
    PG_RESET(landingAssistConfig);
    EXPECT_EQ(0, landingAssistConfig()->enabled);
    EXPECT_EQ(150, landingAssistConfig()->slowAltitudeCm);
}
