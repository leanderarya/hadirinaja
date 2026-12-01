import { describe, expect, it } from "vitest"
import type { PolicyResponse } from "@/lib/policy-editor"
import {
  actorName,
  changesFromPolicy,
  currentOrganizationRules,
  memberDirectory,
  organizationSubmission,
  outletSubmissionOverrides,
  overridesFromVersion,
  rulesFromConfiguration,
  scopeChanges,
  toOutletView,
  toOutletViews,
  versionExistsOn,
} from "./-adapters"
import type { OrganizationApiResponse, OutletApiModel } from "./-api"

const TODAY = "2026-11-28"

function outlet(overrides: Partial<OutletApiModel> = {}): OutletApiModel {
  return {
    id: 7,
    name: "Outlet Contoh",
    address: "Jl. Contoh 1",
    business_unit_id: 2,
    latitude: -6.9667,
    longitude: 110.4167,
    radius_meters: 75,
    employee_count: 4,
    ...overrides,
  }
}

function policy(
  overrides: {
    effective?: Partial<PolicyResponse["effective"]>
    history?: PolicyResponse["history"]
  } = {}
): PolicyResponse {
  return {
    effective_date: TODAY,
    effective: {
      effective_from: "2026-11-01",
      configuration: null,
      tenant_default: null,
      outlet_overrides: {},
      tenant_version_id: null,
      outlet_version_id: null,
      ...overrides.effective,
    },
    history: overrides.history ?? null,
  }
}

const CONFIGURATION = {
  late_tolerance_minutes: 5,
  check_in_window: { early_minutes: 60, late_minutes: 60 },
  attendance_mode: "personal" as const,
  personal_location_validation: {
    required: true as const,
    radius_meters: 100,
    latitude: -6.9,
    longitude: 110.4,
  },
  retroactive_request_limit_days: 7,
  operational_review: {
    schedule_change_reason_required: true as const,
    minimum_notice_hours: 24,
  },
  require_personal_photo: true,
}

describe("outlet view mapping", () => {
  it("maps the organization payload to list rows", () => {
    const organization: OrganizationApiResponse = {
      tenant: { id: 1, name: "Kopi Contoh" },
      roles: ["owner"],
      business_units: [{ id: 2, name: "Pusat" }],
      outlets: [outlet()],
      employee_count: 9,
    }
    const view = toOutletViews(organization)
    expect(view.tenantName).toBe("Kopi Contoh")
    expect(view.businessUnits).toEqual([{ id: 2, name: "Pusat" }])
    expect(view.outlets).toEqual([
      {
        id: "7",
        name: "Outlet Contoh",
        address: "Jl. Contoh 1",
        latitude: -6.9667,
        longitude: 110.4167,
        employeeCount: 4,
        checkInDistances: [],
      },
    ])
  })

  it("keeps a missing address and coordinate as empty, not zero", () => {
    const view = toOutletView(
      outlet({ address: null, latitude: null, longitude: null })
    )
    expect(view.address).toBe("")
    expect(view.latitude).toBeNull()
    expect(view.longitude).toBeNull()
  })

  it("does not invent a check-in distance series (B1 is not merged)", () => {
    expect(toOutletView(outlet()).checkInDistances).toEqual([])
  })
})

describe("rule mapping", () => {
  it("reads radius, photo and tolerance from the configuration", () => {
    expect(rulesFromConfiguration(CONFIGURATION)).toEqual({
      radiusMeters: 100,
      photoRequired: true,
      forgotCheckoutHours: 16,
      attendanceMode: "personal",
      lateToleranceMinutes: 5,
      latitude: -6.9,
      longitude: 110.4,
    })
  })

  it("falls back to the backend defaults without a version", () => {
    expect(rulesFromConfiguration(null)).toEqual({
      radiusMeters: 100,
      photoRequired: false,
      forgotCheckoutHours: 16,
      attendanceMode: "personal",
      lateToleranceMinutes: 5,
    })
  })

  it("treats an absent photo flag as not required", () => {
    const { require_personal_photo: _omit, ...withoutPhoto } = CONFIGURATION
    expect(
      rulesFromConfiguration(withoutPhoto as typeof CONFIGURATION).photoRequired
    ).toBe(false)
  })

  it("maps only the override keys an outlet version can carry", () => {
    expect(
      overridesFromVersion({
        personal_location_validation: { radius_meters: 50 },
        late_tolerance_minutes: 10,
        unknown: "ignored",
      })
    ).toEqual({ radiusMeters: 50, lateToleranceMinutes: 10 })
    expect(overridesFromVersion({})).toEqual({})
    expect(
      overridesFromVersion([] as unknown as Record<string, unknown>)
    ).toEqual({})
    expect(overridesFromVersion(null)).toEqual({})
  })
})

describe("actor names", () => {
  it("uses the directory name, else the id fallback", () => {
    const directory = new Map([[11, "Sari Pemilik"]])
    expect(actorName(11, directory)).toBe("Sari Pemilik")
    expect(actorName(12, directory)).toBe("Pengguna #12")
    expect(actorName(null, directory)).toBe("Pengguna")
  })

  it("indexes members by user id only when the API sends one", () => {
    const directory = memberDirectory([
      { id: 3, name: "Sari", roles: ["owner"], status: "active", user_id: 11 },
      { id: 4, name: "Budi", roles: ["supervisor"], status: "active" },
    ])
    expect(directory.get(11)).toBe("Sari")
    expect(directory.size).toBe(1)
  })
})

describe("change history", () => {
  const history: PolicyResponse["history"] = {
    tenant_versions: [
      {
        id: 5,
        effective_from: "2026-11-01",
        configuration: CONFIGURATION,
        reason: "Aturan awal",
        actor_user_id: 11,
      },
      {
        id: 6,
        effective_from: "2026-12-01",
        configuration: {
          ...CONFIGURATION,
          personal_location_validation: { required: true, radius_meters: 50 },
        },
        reason: "Musim hujan",
        actor_user_id: 12,
      },
    ],
    outlet_versions: [
      {
        id: 9,
        effective_from: "2026-11-10",
        overrides: { personal_location_validation: { radius_meters: 25 } },
        reason: "Dalam mal",
        actor_user_id: 11,
      },
    ],
  }

  it("builds organization rows with actor names", () => {
    const rows = changesFromPolicy(
      policy({ history }),
      "org",
      new Map([[11, "Sari Pemilik"]])
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      id: "org-5",
      scope: "org",
      effectiveFrom: "2026-11-01",
      actor: "Sari Pemilik",
      reason: "Aturan awal",
    })
    expect(rows[1].actor).toBe("Pengguna #12")
    expect(rows[1].values).toMatchObject({ radiusMeters: 50 })
  })

  it("prefers the server-resolved actor name over the directory", () => {
    const rows = changesFromPolicy(
      policy({
        history: {
          tenant_versions: [
            { ...history.tenant_versions[0], actor_name: "Sari Pemilik" },
            { ...history.tenant_versions[1], actor_name: null },
          ],
          outlet_versions: [],
        },
      }),
      "org",
      new Map([[12, "Nama Direktori"]])
    )
    expect(rows[0].actor).toBe("Sari Pemilik")
    // A null actor_name keeps the previous fallback behaviour.
    expect(rows[1].actor).toBe("Nama Direktori")
  })

  it("builds outlet rows from the override map", () => {
    const rows = changesFromPolicy(policy({ history }), "7", new Map())
    expect(rows).toEqual([
      {
        id: "7-9",
        scope: "7",
        effectiveFrom: "2026-11-10",
        actor: "Pengguna #11",
        reason: "Dalam mal",
        values: { radiusMeters: 25 },
      },
    ])
  })

  it("returns no rows when history is hidden from a Supervisor", () => {
    expect(
      changesFromPolicy(policy({ history: null }), "org", new Map())
    ).toEqual([])
  })

  it("adds the effective version when history hides it", () => {
    const rows = scopeChanges(
      policy({
        effective: { tenant_default: CONFIGURATION },
      }),
      "org",
      new Map(),
      TODAY
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      scope: "org",
      effectiveFrom: "2026-11-01",
      values: { radiusMeters: 100 },
    })
  })

  it("does not duplicate the row already in force", () => {
    const rows = scopeChanges(policy({ history }), "org", new Map(), TODAY)
    expect(rows).toHaveLength(2)
  })
})

describe("current rules", () => {
  it("prefers the tenant default then the effective configuration", () => {
    expect(
      currentOrganizationRules(
        policy({ effective: { tenant_default: CONFIGURATION } })
      ).radiusMeters
    ).toBe(100)
    expect(currentOrganizationRules(policy())).toEqual({
      radiusMeters: 100,
      photoRequired: false,
      forgotCheckoutHours: 16,
      attendanceMode: "personal",
      lateToleranceMinutes: 5,
    })
  })
})

describe("submission bodies", () => {
  it("sends the whole configuration with the edited radius", () => {
    const body = organizationSubmission(
      policy({ effective: { tenant_default: CONFIGURATION } }),
      250
    )
    expect(body.personal_location_validation.radius_meters).toBe(250)
    expect(body.personal_location_validation.latitude).toBe(-6.9)
    expect(body.attendance_mode).toBe("personal")
    expect(body.require_personal_photo).toBe(true)
    // The API rejects unknown keys, so nothing else may appear.
    expect(Object.keys(body).sort()).toEqual(
      [
        "attendance_mode",
        "auto_checkout_hours",
        "check_in_window",
        "late_tolerance_minutes",
        "operational_review",
        "personal_location_validation",
        "require_personal_photo",
        "retroactive_request_limit_days",
      ].sort()
    )
  })

  it("keeps existing outlet overrides and sets the radius", () => {
    const overrides = outletSubmissionOverrides(
      policy({
        effective: {
          outlet_overrides: {
            personal_location_validation: { radius_meters: 40, latitude: -6.9 },
            late_tolerance_minutes: 10,
          },
        },
      }),
      75
    )
    expect(overrides).toEqual({
      personal_location_validation: { radius_meters: 75, latitude: -6.9 },
      late_tolerance_minutes: 10,
    })
  })

  it("drops the radius override to return to the organization", () => {
    const overrides = outletSubmissionOverrides(
      policy({
        effective: {
          outlet_overrides: {
            personal_location_validation: { radius_meters: 40, latitude: -6.9 },
          },
        },
      }),
      null
    )
    expect(overrides).toEqual({
      personal_location_validation: { latitude: -6.9 },
    })
  })

  it("never resends a legacy disabled location check", () => {
    const overrides = outletSubmissionOverrides(
      policy({
        effective: {
          outlet_overrides: {
            personal_location_validation: { required: false, radius_meters: 100 },
          },
        },
      }),
      80
    )
    expect(overrides).toEqual({
      personal_location_validation: { radius_meters: 80 },
    })
  })

  it("removes an empty override group", () => {
    const overrides = outletSubmissionOverrides(
      policy({
        effective: {
          outlet_overrides: {
            personal_location_validation: { radius_meters: 40 },
          },
        },
      }),
      null
    )
    expect(overrides).toEqual({})
  })

  it("adds the moved point together with the radius", () => {
    const overrides = outletSubmissionOverrides(
      policy({
        effective: {
          outlet_overrides: {
            personal_location_validation: {
              radius_meters: 40,
              latitude: -6.9,
              longitude: 110.4,
            },
          },
        },
      }),
      50,
      { latitude: -6.95, longitude: 110.45 }
    )
    expect(overrides).toEqual({
      personal_location_validation: {
        radius_meters: 50,
        latitude: -6.95,
        longitude: 110.45,
      },
    })
  })

  it("drops the point from the override when it is reverted", () => {
    const overrides = outletSubmissionOverrides(
      policy({
        effective: {
          outlet_overrides: {
            personal_location_validation: {
              radius_meters: 40,
              latitude: -6.9,
              longitude: 110.4,
            },
          },
        },
      }),
      40,
      null
    )
    expect(overrides).toEqual({
      personal_location_validation: { radius_meters: 40 },
    })
  })

  it("keeps the existing point when no point argument is passed", () => {
    const overrides = outletSubmissionOverrides(
      policy({
        effective: {
          outlet_overrides: {
            personal_location_validation: { radius_meters: 40, latitude: -6.9 },
          },
        },
      }),
      75
    )
    expect(overrides).toEqual({
      personal_location_validation: { radius_meters: 75, latitude: -6.9 },
    })
  })

  it("reads a point out of an outlet version", () => {
    expect(
      overridesFromVersion({
        personal_location_validation: {
          radius_meters: 40,
          latitude: -6.95,
          longitude: 110.45,
        },
      })
    ).toEqual({ radiusMeters: 40, latitude: -6.95, longitude: 110.45 })
  })

  it("knows when a version already exists on the date", () => {
    const history: PolicyResponse["history"] = {
      tenant_versions: [
        {
          id: 5,
          effective_from: "2026-12-01",
          configuration: CONFIGURATION,
          reason: "x",
          actor_user_id: 1,
        },
      ],
      outlet_versions: [],
    }
    const read = policy({ history })
    expect(versionExistsOn(read, "org", "2026-12-01")).toBe(true)
    expect(versionExistsOn(read, "org", "2026-12-02")).toBe(false)
    expect(versionExistsOn(read, "7", "2026-12-01")).toBe(false)
    expect(versionExistsOn(null, "org", "2026-12-01")).toBe(false)
  })
})
