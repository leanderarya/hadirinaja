# Hari ini board and evidence metadata API

[Back to backoffice](README.md)

Implements G1, G2 and G10 of the backoffice API gap analysis. Additive only: no existing field was renamed or removed, and CSV columns are unchanged.

Data minimisation: no manager-facing response exposes an employee's raw GPS position. Evidence objects carry only the derived `distance_meters` to the outlet point and the capture `accuracy_meters`, which is all the UI needs. The outlet point on the board (`outlets[].latitude/longitude/radius_meters`) is the outlet's own location, not an employee's, and is returned as before.

## GET `/api/v1/management/attendance/board`

Query parameters:

- `date` — `YYYY-MM-DD` on the Asia/Jakarta (WIB) calendar. Defaults to today in Asia/Jakarta.
- `outlet_ids[]` — optional outlet filter. Must be inside the caller's scope.

Permission: Owner sees every tenant outlet; Supervisor sees only `TenantAuthorization::outletsFor` outlets (requesting an outlet outside scope returns 403); every other role returns 403.

The roster is every active employee assigned to each outlet on that date, including employees who have not checked in (`state: "belum"`). The outlet point and radius come from the effective attendance policy for that outlet on that date, not from the outlet row.

`state` is `belum` (no session), `bekerja` (checked in, not out) or `pulang` (checked out). `status` and `review_indicators` match `GET /management/attendance`.

The photo binary and storage path are never returned. `photo_available` is `true` only when evidence exists and is within its retention window; fetch the image through `GET /management/attendance/events/{event}/evidence`.

`distance_meters` is the haversine distance from the event to the policy outlet point (metres, rounded to 2 dp), computed server-side, `null` when either location is unknown.

```json
{
  "date": "2026-11-28",
  "outlets": [
    {
      "id": 3,
      "name": "Outlet Utama",
      "address": "Jl. Contoh 1",
      "latitude": -6.2,
      "longitude": 106.816666,
      "radius_meters": 100
    }
  ],
  "employees": [
    {
      "employee_id": 11,
      "name": "Karyawan Satu",
      "outlet_id": 3,
      "photo_url": null,
      "state": "pulang",
      "session": {
        "id": 250,
        "check_in_at": "2026-11-28T01:00:00+00:00",
        "check_out_at": "2026-11-28T10:00:00+00:00",
        "status": "closed",
        "review_indicators": ["late_arrival"],
        "check_in": {
          "event_id": 901,
          "recorded_at": "2026-11-28T01:00:00+00:00",
          "photo_available": true,
          "expires_at": "2027-02-26T01:00:00+00:00",
          "accuracy_meters": 10.0,
          "distance_meters": 55.6
        },
        "check_out": {
          "event_id": 902,
          "recorded_at": "2026-11-28T10:00:00+00:00",
          "photo_available": false,
          "expires_at": null,
          "accuracy_meters": null,
          "distance_meters": null
        }
      }
    },
    {
      "employee_id": 12,
      "name": "Karyawan Dua",
      "outlet_id": 3,
      "photo_url": null,
      "state": "belum",
      "session": null
    }
  ]
}
```

`photo_url` is always `null` for now: the employee record carries no profile photo, and attendance photos are served only through the evidence endpoint.

## Evidence metadata on existing rows

`GET /management/attendance` — each `sessions[].events[]` keeps its legacy `has_evidence` field and adds:

```json
{
  "id": 901,
  "type": "check_in",
  "origin": "personal",
  "recorded_at": "2026-11-28T01:00:00+00:00",
  "has_evidence": true,
  "available": true,
  "expires_at": "2027-02-26T01:00:00+00:00",
  "accuracy_meters": 10.0,
  "distance_meters": 55.6
}
```

`AttendanceReportingService::shapeRows` (used by `/management/reports/attendance` and its detail) adds a matching `sessions[].events[]` array without `has_evidence`:

```json
{
  "id": 901,
  "type": "check_in",
  "origin": "personal",
  "recorded_at": "2026-11-28T01:00:00+00:00",
  "available": true,
  "expires_at": "2027-02-26T01:00:00+00:00",
  "accuracy_meters": 10.0,
  "distance_meters": 55.6
}
```
