<?php

namespace Tests\Unit;

use App\Support\Geo;
use PHPUnit\Framework\TestCase;

class GeoTest extends TestCase
{
    public function test_distance_is_zero_for_identical_points(): void
    {
        $this->assertSame(0.0, Geo::distanceMeters(-6.2, 106.816666, -6.2, 106.816666));
    }

    public function test_one_thousandth_of_a_latitude_degree_is_about_111_metres(): void
    {
        $this->assertEqualsWithDelta(111.32, Geo::distanceMeters(-6.2, 106.816666, -6.199, 106.816666), 0.5);
    }

    public function test_longitude_distance_shrinks_toward_the_equator_relative_to_the_pole(): void
    {
        $equator = Geo::distanceMeters(0.0, 0.0, 0.0, 0.001);
        $jakarta = Geo::distanceMeters(-6.2, 106.816666, -6.2, 106.817666);

        $this->assertGreaterThan($jakarta, $equator);
    }
}
