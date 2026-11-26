export const PREVIEW_TODAY = "2026-11-26"
export const PREVIEW_TIMEZONE = "Asia/Jakarta"

export type PreviewRole = "owner" | "supervisor" | "employee"

export const PREVIEW_EMPLOYEES = [
  {
    rekapId: "e01",
    hariIniId: "k01",
    profileId: "emp-01",
    name: "Karyawan Contoh 01",
    outletId: "utara",
    role: "owner",
  },
  {
    rekapId: "e02",
    hariIniId: "k02",
    profileId: "emp-02",
    name: "Karyawan Contoh 02",
    outletId: "utara",
    role: "supervisor",
  },
  {
    rekapId: "e03",
    hariIniId: "k03",
    profileId: "emp-03",
    name: "Karyawan Contoh 03",
    outletId: "utara",
    role: "supervisor",
  },
  {
    rekapId: "e04",
    hariIniId: "k04",
    profileId: "emp-04",
    name: "Karyawan Contoh 04",
    outletId: "utara",
    role: "employee",
  },
  {
    rekapId: "e05",
    hariIniId: "k05",
    profileId: "emp-05",
    name: "Karyawan Contoh 05",
    outletId: "selatan",
    role: "employee",
  },
  {
    rekapId: "e06",
    hariIniId: "k06",
    profileId: "emp-06",
    name: "Karyawan Contoh 06",
    outletId: "selatan",
    role: "employee",
  },
  {
    rekapId: "e07",
    hariIniId: "k07",
    profileId: "emp-07",
    name: "Karyawan Contoh 07",
    outletId: "selatan",
    role: "employee",
  },
  {
    rekapId: "e08",
    hariIniId: "k08",
    profileId: "emp-08",
    name: "Karyawan Contoh 08",
    outletId: "timur",
    role: "employee",
  },
  {
    rekapId: "e09",
    hariIniId: "k09",
    profileId: "emp-09",
    name: "Karyawan Contoh 09",
    outletId: "timur",
    role: "employee",
  },
] as const satisfies readonly {
  rekapId: string
  hariIniId: string
  profileId: string
  name: string
  outletId: string
  role: PreviewRole
}[]

export type PreviewOutletId = "utara" | "selatan" | "timur" | "barat"

export type PreviewOutlet = {
  id: PreviewOutletId
  name: string
  radiusMeters: number
  apiId?: number
  timezone: string
  opensAt: string
  closingTime?: string
  latitude: number
  longitude: number
}

export const PREVIEW_OUTLETS: PreviewOutlet[] = [
  {
    id: "utara",
    name: "Outlet Utara",
    radiusMeters: 50,
    apiId: 1,
    timezone: PREVIEW_TIMEZONE,
    opensAt: "08.00",
    closingTime: "17.00",
    latitude: -6.2,
    longitude: 106.8166,
  },
  {
    id: "selatan",
    name: "Outlet Selatan",
    radiusMeters: 100,
    apiId: 2,
    timezone: PREVIEW_TIMEZONE,
    opensAt: "13.00",
    closingTime: "21.00",
    latitude: -6.2615,
    longitude: 106.8106,
  },
  {
    id: "timur",
    name: "Outlet Timur",
    radiusMeters: 100,
    apiId: 3,
    timezone: PREVIEW_TIMEZONE,
    opensAt: "08.00",
    closingTime: "17.00",
    latitude: -6.2,
    longitude: 106.9,
  },
  {
    id: "barat",
    name: "Outlet Barat",
    radiusMeters: 100,
    timezone: PREVIEW_TIMEZONE,
    opensAt: "08.00",
    closingTime: "17.00",
    latitude: -6.2,
    longitude: 106.7,
  },
]

export type PreviewReviewIndicator =
  | "outside_radius"
  | "photo_missing"
  | "missing_checkout_yesterday"

type PreviewEvidence = {
  distanceMeters: number
  accuracyMeters: number
  photoAvailable: boolean
}

export type PreviewTodaySession = {
  employeeId: (typeof PREVIEW_EMPLOYEES)[number]["rekapId"]
  checkIn: string
  checkOut: string | null
  checkInEvidence: PreviewEvidence
  checkOutEvidence: PreviewEvidence | null
  reviewIndicators: PreviewReviewIndicator[]
}

export const PREVIEW_TODAY_SESSIONS: PreviewTodaySession[] = [
  {
    employeeId: "e01",
    checkIn: "06.55",
    checkOut: null,
    checkInEvidence: {
      distanceMeters: 140,
      accuracyMeters: 9,
      photoAvailable: true,
    },
    checkOutEvidence: null,
    reviewIndicators: ["outside_radius"],
  },
  {
    employeeId: "e02",
    checkIn: "07.48",
    checkOut: null,
    checkInEvidence: {
      distanceMeters: 18,
      accuracyMeters: 11,
      photoAvailable: true,
    },
    checkOutEvidence: null,
    reviewIndicators: [],
  },
  {
    employeeId: "e03",
    checkIn: "06.02",
    checkOut: "08.05",
    checkInEvidence: {
      distanceMeters: 12,
      accuracyMeters: 12,
      photoAvailable: true,
    },
    checkOutEvidence: {
      distanceMeters: 15,
      accuracyMeters: 12,
      photoAvailable: true,
    },
    reviewIndicators: [],
  },
  {
    employeeId: "e05",
    checkIn: "07.02",
    checkOut: null,
    checkInEvidence: {
      distanceMeters: 24,
      accuracyMeters: 14,
      photoAvailable: true,
    },
    checkOutEvidence: null,
    reviewIndicators: ["missing_checkout_yesterday"],
  },
  {
    employeeId: "e06",
    checkIn: "07.55",
    checkOut: null,
    checkInEvidence: {
      distanceMeters: 31,
      accuracyMeters: 18,
      photoAvailable: true,
    },
    checkOutEvidence: null,
    reviewIndicators: [],
  },
  {
    employeeId: "e07",
    checkIn: "06.10",
    checkOut: "08.20",
    checkInEvidence: {
      distanceMeters: 9,
      accuracyMeters: 12,
      photoAvailable: true,
    },
    checkOutEvidence: {
      distanceMeters: 22,
      accuracyMeters: 12,
      photoAvailable: true,
    },
    reviewIndicators: [],
  },
  {
    employeeId: "e08",
    checkIn: "07.10",
    checkOut: null,
    checkInEvidence: {
      distanceMeters: 40,
      accuracyMeters: 20,
      photoAvailable: true,
    },
    checkOutEvidence: null,
    reviewIndicators: [],
  },
  {
    employeeId: "e09",
    checkIn: "08.12",
    checkOut: null,
    checkInEvidence: {
      distanceMeters: 16,
      accuracyMeters: 8,
      photoAvailable: true,
    },
    checkOutEvidence: null,
    reviewIndicators: [],
  },
]
