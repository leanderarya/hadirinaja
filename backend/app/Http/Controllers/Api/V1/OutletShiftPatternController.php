<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Outlet;
use App\Models\TenantMembership;
use App\Services\OutletShiftPatternService;
use App\Services\TenantAuthorization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OutletShiftPatternController extends Controller
{
    public function __construct(
        private readonly OutletShiftPatternService $patterns,
        private readonly TenantAuthorization $authorization,
    ) {}

    public function show(Request $request, int $outlet): JsonResponse
    {
        $actor = $this->activeMembership($request);

        return response()->json(['shifts' => $this->patterns->list($actor, $outlet)]);
    }

    public function replace(Request $request, int $outlet): JsonResponse
    {
        $this->authorization->requireOwner($this->activeMembership($request));
        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'shifts' => ['required', 'array', 'max:20'],
            'shifts.*' => ['required', 'array:name,start_time,end_time,crosses_midnight,target,weekdays'],
            'shifts.*.name' => ['required', 'string', 'min:1', 'max:120'],
            'shifts.*.start_time' => ['required', 'date_format:H:i'],
            'shifts.*.end_time' => ['required', 'date_format:H:i'],
            'shifts.*.crosses_midnight' => ['sometimes', 'boolean'],
            'shifts.*.target' => ['nullable', 'integer', 'min:1'],
            'shifts.*.weekdays' => ['required', 'array', 'min:1'],
            'shifts.*.weekdays.*' => ['required', 'integer', 'between:1,7', 'distinct'],
        ]);

        return response()->json(['shifts' => $this->patterns->replace($this->activeMembership($request), $outlet, $validated['shifts'], $validated['reason'])]);
    }

    private function activeMembership(Request $request): TenantMembership
    {
        /** @var TenantMembership $membership */
        $membership = $request->attributes->get('activeMembership');
        abort_unless($membership instanceof TenantMembership, 403);

        return $membership;
    }
}
