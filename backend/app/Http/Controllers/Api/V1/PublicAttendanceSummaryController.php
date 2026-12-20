<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\PublicAttendanceSummaryService;
use Illuminate\Http\JsonResponse;

final class PublicAttendanceSummaryController extends Controller
{
    public function __invoke(PublicAttendanceSummaryService $service): JsonResponse
    {
        $summary = $service->summary();

        if ($summary === null) {
            return response()->json(['message' => 'Not found.'], 404);
        }

        return response()->json($summary);
    }
}
