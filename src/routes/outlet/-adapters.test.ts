import { describe, expect, it } from "vitest"
import {
  buildPolicySnapshot,
  changedPolicyFields,
  type PolicyResponse,
  policyDefaults,
  policyDraft,
  policyToday,
} from "@/lib/policy-editor"
import {
  actorName,
  changesFromPolicy,
  currentFullOrganizationRules,
  currentOrganizationRules,
  displayReason,
  fullOrganizationSubmission,
  fullOutletSubmissionOverrides,
  fullOverridesFromVersion,
  fullRulesFromConfiguration,
  fullScopeChanges,
  memberDirectory,
  organizationSubmission,
  outletSubmissionOverrides,
  overridesFromVersion,
  rulesFromConfiguration,
  scopeChanges,
  sectionChangeReason,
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
    max_accuracy_meters: 50,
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
        archivedAt: undefined,
        address: "Jl. Contoh 1",
        businessUnitId: 2,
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

  it("reads all 11 policy fields with max_accuracy_meters fallback", () => {
    const legacy = structuredClone(CONFIGURATION)
    delete (legacy.personal_location_validation as { max_accuracy_meters?: number }).max_accuracy_meters
    expect(fullRulesFromConfiguration(legacy)).toEqual({
      radiusMeters: 100,
      maxAccuracyMeters: 50,
      latitude: -6.9,
      longitude: 110.4,
      lateToleranceMinutes: 5,
      attendanceMode: "personal",
      photoRequired: true,
      forgotCheckoutHours: 16,
      earlyMinutes: 60,
      lateMinutes: 60,
      retroactiveRequestLimitDays: 7,
      minimumNoticeHours: 24,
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
    expect(fullRulesFromConfiguration(null).maxAccuracyMeters).toBe(50)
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

  it("maps all 11 override keys including advanced fields", () => {
    expect(
      fullOverridesFromVersion({
        personal_location_validation: {
          radius_meters: 40,
          max_accuracy_meters: 35,
          latitude: -6.2,
          longitude: 106.8,
        },
        late_tolerance_minutes: 10,
        attendance_mode: "hybrid",
        require_personal_photo: true,
        auto_checkout_hours: null,
        check_in_window: { early_minutes: 30, late_minutes: 90 },
        retroactive_request_limit_days: 14,
        operational_review: { minimum_notice_hours: 48 },
      })
    ).toEqual({
      radiusMeters: 40,
      maxAccuracyMeters: 35,
      latitude: -6.2,
      longitude: 106.8,
      lateToleranceMinutes: 10,
      attendanceMode: "hybrid",
      photoRequired: true,
      forgotCheckoutHours: null,
      earlyMinutes: 30,
      lateMinutes: 90,
      retroactiveRequestLimitDays: 14,
      minimumNoticeHours: 48,
    })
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
        overrides: {
          personal_location_validation: {
            radius_meters: 25,
            max_accuracy_meters: 35,
          },
        },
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
    const fullRows = fullScopeChanges(policy({ history }), "7", new Map(), TODAY)
    expect(fullRows[0]?.values).toEqual({
      radiusMeters: 25,
      maxAccuracyMeters: 35,
    })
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
    expect(currentFullOrganizationRules(policy()).retroactiveRequestLimitDays).toBe(7)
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

  it("matches policy-editor buildPolicySnapshot payload for full tenant field set", () => {
    const baseConfig = structuredClone(policyDefaults)
    const response = policy({
      effective: {
        tenant_default: baseConfig,
        configuration: baseConfig,
      },
    })
    const draft = policyDraft(baseConfig)
    draft["check_in_window.early_minutes"] = "45"
    draft["check_in_window.late_minutes"] = "90"
    draft.late_tolerance_minutes = "12"
    draft["personal_location_validation.radius_meters"] = "150"
    draft["personal_location_validation.max_accuracy_meters"] = "35"
    draft.attendance_mode = "hybrid"
    draft.retroactive_request_limit_days = "14"
    draft["operational_review.minimum_notice_hours"] = "48"

    const legacyPayload = buildPolicySnapshot(
      response,
      "tenant",
      changedPolicyFields(baseConfig, draft),
      draft
    )
    const outletPayload = fullOrganizationSubmission(response, {
      earlyMinutes: 45,
      lateMinutes: 90,
      lateToleranceMinutes: 12,
      radiusMeters: 150,
      maxAccuracyMeters: 35,
      attendanceMode: "hybrid",
      retroactiveRequestLimitDays: 14,
      minimumNoticeHours: 48,
    })

    expect(outletPayload).toEqual(legacyPayload)
  })

  it("matches policy-editor buildPolicySnapshot payload for outlet overrides", () => {
    const baseConfig = structuredClone(policyDefaults)
    const existingOverrides = {
      late_tolerance_minutes: 10,
      personal_location_validation: { latitude: -6.2, longitude: 106.8 },
    }
    const response = policy({
      effective: {
        tenant_default: baseConfig,
        configuration: baseConfig,
        outlet_overrides: existingOverrides,
      },
    })
    const draft = policyDraft(baseConfig)
    draft["check_in_window.early_minutes"] = "30"
    draft["personal_location_validation.max_accuracy_meters"] = "35"
    draft.retroactive_request_limit_days = "10"
    draft["operational_review.minimum_notice_hours"] = "12"

    const legacyOverrides = buildPolicySnapshot(
      response,
      "outlet",
      changedPolicyFields(baseConfig, draft),
      draft
    )
    const outletOverrides = fullOutletSubmissionOverrides(response, {
      earlyMinutes: 30,
      maxAccuracyMeters: 35,
      retroactiveRequestLimitDays: 10,
      minimumNoticeHours: 12,
    })

    expect(outletOverrides).toEqual(legacyOverrides)
    expect(outletOverrides).not.toHaveProperty("attendance_mode")
  })

  it("removes a single field override and cleans empty nested objects when reverting to Semua outlet", () => {
    const response = policy({
      effective: {
        outlet_overrides: {
          late_tolerance_minutes: 10,
          attendance_mode: "kiosk",
          require_personal_photo: true,
          auto_checkout_hours: 12,
          retroactive_request_limit_days: 14,
          check_in_window: { early_minutes: 30, late_minutes: 90 },
          personal_location_validation: {
            radius_meters: 50,
            max_accuracy_meters: 35,
            latitude: -6.2,
            longitude: 106.8,
          },
          operational_review: { minimum_notice_hours: 48 },
        },
      },
    })

    const afterMaxAccuracyRevert = fullOutletSubmissionOverrides(response, {
      maxAccuracyMeters: "inherit",
    })
    expect(afterMaxAccuracyRevert).toMatchObject({
      personal_location_validation: {
        radius_meters: 50,
        latitude: -6.2,
        longitude: 106.8,
      },
    })
    expect(
      (afterMaxAccuracyRevert.personal_location_validation as Record<string, unknown>)
        .max_accuracy_meters
    ).toBeUndefined()

    const afterNoticeRevert = fullOutletSubmissionOverrides(response, {
      minimumNoticeHours: "inherit",
    })
    expect(afterNoticeRevert).not.toHaveProperty("operational_review")

    const afterWindowRevert = fullOutletSubmissionOverrides(response, {
      earlyMinutes: "inherit",
      lateMinutes: "inherit",
    })
    expect(afterWindowRevert).not.toHaveProperty("check_in_window")

    const afterAllSimpleReverts = fullOutletSubmissionOverrides(response, {
      lateToleranceMinutes: "inherit",
      attendanceMode: "inherit",
      photoRequired: "inherit",
      forgotCheckoutHours: "inherit",
      retroactiveRequestLimitDays: "inherit",
    })
    expect(afterAllSimpleReverts).not.toHaveProperty("late_tolerance_minutes")
    expect(afterAllSimpleReverts).not.toHaveProperty("attendance_mode")
    expect(afterAllSimpleReverts).not.toHaveProperty("require_personal_photo")
    expect(afterAllSimpleReverts).not.toHaveProperty("auto_checkout_hours")
    expect(afterAllSimpleReverts).not.toHaveProperty("retroactive_request_limit_days")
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

  it("detects today in Asia/Jakarta and revise_existing when a version for today exists", () => {
    const todayInJakarta = policyToday(new Date("2026-11-28T17:30:00.000Z"))
    expect(todayInJakarta).toBe("2026-11-29")

    const history: PolicyResponse["history"] = {
      tenant_versions: [
        {
          id: 5,
          effective_from: todayInJakarta,
          configuration: CONFIGURATION,
          reason: "Revisi hari ini",
          actor_user_id: 1,
        },
      ],
      outlet_versions: [
        {
          id: 9,
          effective_from: todayInJakarta,
          overrides: { late_tolerance_minutes: 10 },
          reason: "Revisi outlet hari ini",
          actor_user_id: 1,
        },
      ],
    }
    const read = policy({ history })
    expect(versionExistsOn(read, "org", todayInJakarta)).toBe(true)
    expect(versionExistsOn(read, "7", todayInJakarta)).toBe(true)
    expect(versionExistsOn(read, "org", "2026-11-30")).toBe(false)
    expect(versionExistsOn(null, "org", todayInJakarta)).toBe(false)
  })

  it("generates audit reasons of at least 3 chars", () => {
    expect(sectionChangeReason("Lokasi", "Radius 50 m")).toBe(
      "Lokasi: Radius 50 m"
    )
    expect(sectionChangeReason("Jam absen").length).toBeGreaterThanOrEqual(3)
  })
})

describe("displayReason", () => {
  it("shows the seeded legacy reason in current wording", () => {
    expect(displayReason("Kebijakan awal tenant.")).toBe("Aturan awal")
    expect(displayReason("Musim hujan")).toBe("Musim hujan")
    expect(displayReason(null)).toBe("")
  })
})
