export type CatalogItem = {
  id: string
  label: string
  importPath: string
}

export type CatalogCategory = {
  id: string
  label: string
  items: CatalogItem[]
}

export const catalogCategories: CatalogCategory[] = [
  {
    id: "backoffice-nexus",
    label: "Backoffice · Nexus",
    items: [
      {
        id: "backoffice-reduced-motion",
        label: "Reduced motion",
        importPath: "@/components/backoffice/reduced-motion",
      },
      {
        id: "backoffice-status-badge",
        label: "Status badge",
        importPath: "@/components/backoffice/status-badge",
      },
      {
        id: "backoffice-dirty-save-bar",
        label: "Dirty save bar",
        importPath: "@/components/backoffice/dirty-save-bar",
      },
      {
        id: "backoffice-kpi-tabs",
        label: "KPI tabs",
        importPath: "@/components/backoffice/kpi-tabs",
      },
      {
        id: "backoffice-selectable-row",
        label: "Selectable row",
        importPath: "@/components/backoffice/selectable-row",
      },
      {
        id: "backoffice-detail-section",
        label: "Detail section",
        importPath: "@/components/backoffice/detail-section",
      },
      {
        id: "backoffice-toast",
        label: "Toast",
        importPath: "@/components/backoffice/toast",
      },
      {
        id: "backoffice-page-header",
        label: "Page header",
        importPath: "@/components/backoffice/page-header",
      },
      {
        id: "backoffice-empty-state",
        label: "Empty, error and no-access state",
        importPath: "@/components/backoffice/empty-state",
      },
      {
        id: "backoffice-hari-ini-board",
        label: "Hari ini board, detail sheet and side panels",
        importPath: "@/components/backoffice/hari-ini/panel",
      },
    ],
  },
  {
    id: "r2c-operations",
    label: "R2C · Slice 02B",
    items: [
      {
        id: "weekly-planner-board",
        label: "Weekly planner board",
        importPath: "@/components/weekly-planner-board",
      },
      {
        id: "r2c-work-week",
        label: "Work-week control",
        importPath: "@/components/r2c/operational-blocks",
      },
      {
        id: "r2c-schedule-matrix",
        label: "Weekly schedule matrix",
        importPath: "@/components/r2c/operational-blocks",
      },
      {
        id: "r2c-operation-summary",
        label: "Read-first operational summary",
        importPath: "@/components/r2c/operational-blocks",
      },
    ],
  },
  {
    id: "r2c-screens",
    label: "R2C · Slice 02A",
    items: [
      {
        id: "r2c-shift-template-explorer",
        label: "Shift Template Explorer",
        importPath: "@/components/r2c/shift-template-explorer",
      },
      {
        id: "r2c-page-heading-minimal",
        label: "Minimal Settings heading",
        importPath: "@/components/r2c/screen-blocks",
      },
      {
        id: "r2c-page-heading",
        label: "Page heading",
        importPath: "@/components/r2c/screen-blocks",
      },
      {
        id: "r2c-report-navigation",
        label: "Report section navigation",
        importPath: "@/components/r2c/screen-blocks",
      },
      {
        id: "r2c-scope-banner",
        label: "Scope banner",
        importPath: "@/components/r2c/screen-blocks",
      },
      {
        id: "r2c-work-date-range",
        label: "Work-date range",
        importPath: "@/components/r2c/screen-blocks",
      },
      {
        id: "r2c-followup-card",
        label: "Operational follow-up",
        importPath: "@/components/r2c/screen-blocks",
      },
      {
        id: "r2c-context-drawer",
        label: "Context drawer",
        importPath: "@/components/r2c/screen-blocks",
      },
    ],
  },
  {
    id: "r2c",
    label: "R2C · Slice 01",
    items: [
      { id: "r2c-button", label: "Action · 44 px", importPath: "@/components/ui/button" },
      { id: "r2c-field", label: "Labeled control", importPath: "@/components/r2c/components" },
      { id: "r2c-badge", label: "Status with text", importPath: "@/components/r2c/components" },
      { id: "r2c-tab", label: "Navigation tab", importPath: "@/components/ui/tabs" },
      { id: "r2c-alert", label: "Context and recovery alert", importPath: "@/components/r2c/components" },
      { id: "r2c-metric", label: "Operational KPI", importPath: "@/components/r2c/components" },
      { id: "r2c-record", label: "Entity and result card", importPath: "@/components/r2c/components" },
      { id: "r2c-filter", label: "Filter bar · work date / UTC", importPath: "@/components/r2c/components" },
      { id: "r2c-employee-header", label: "Employee tenant and profile", importPath: "@/components/r2c/components" },
      { id: "r2c-employee-dock", label: "Employee dock", importPath: "@/components/employee-shell" },
      { id: "r2c-membership", label: "Membership capability context", importPath: "@/components/r2c/components" },
      { id: "r2c-roster-row", label: "Roster row", importPath: "@/components/r2c/components" },
      { id: "r2c-roster-card", label: "Mobile roster card", importPath: "@/components/r2c/components" },
      { id: "r2c-queue", label: "Approval queue item", importPath: "@/components/r2c/components" },
      { id: "r2c-evidence", label: "Evidence audit disclosure", importPath: "@/components/r2c/components" },
      { id: "r2c-recovery", label: "Attendance operation recovery", importPath: "@/components/r2c/components" },
      { id: "r2c-settings", label: "Read-first settings section · optional icon (B1)", importPath: "@/components/r2c/components" },
      { id: "r2c-drawer", label: "Dated placement drawer", importPath: "@/components/r2c/components" },
      { id: "r2c-confirmation", label: "Consequence confirmation", importPath: "@/components/r2c/components" },
      { id: "r2c-table-head", label: "Table header cell", importPath: "@/components/ui/table" },
      { id: "r2c-table-cell", label: "Table body cell", importPath: "@/components/ui/table" },
      { id: "r2c-projection", label: "Original / effective / proposed", importPath: "@/components/r2c/components" },
    ],
  },
  {
    id: "tokens",
    label: "Design Tokens",
    items: [
      {
        id: "colors",
        label: "Colors",
        importPath: "src/styles.css",
      },
      {
        id: "typography",
        label: "Typography",
        importPath: "src/styles.css",
      },
      {
        id: "radius",
        label: "Radius",
        importPath: "src/styles.css",
      },
      {
        id: "spacing",
        label: "Spacing",
        importPath: "src/styles.css",
      },
      {
        id: "shadows",
        label: "Shadows",
        importPath: "src/styles.css",
      },
      {
        id: "motion",
        label: "Motion",
        importPath: "src/styles.css",
      },
      {
        id: "logo-tokens",
        label: "Logo Tokens",
        importPath: "src/styles.css",
      },
    ],
  },
  {
    id: "app",
    label: "App Components",
    items: [
      {
        id: "outlet-geofence-map",
        label: "Outlet Geofence Map · 44px zoom controls",
        importPath: "@/components/outlet-geofence-map",
      },
      {
        id: "management-topbar-compact",
        label: "Settings topbar return",
        importPath: "@/components/management-sidebar",
      },
      {
        id: "management-topbar",
        label: "Management Topbar · R2C",
        importPath: "@/components/management-sidebar",
      },
      {
        id: "organization-switcher",
        label: "Organization Switcher · R2C",
        importPath: "@/components/management-sidebar",
      },
      { id: "logo", label: "Logo", importPath: "@/components/logo" },
      {
        id: "employee-navigation",
        label: "Employee Navigation",
        importPath: "@/components/employee-shell",
      },
      {
        id: "employee-topbar",
        label: "Employee Top Bar",
        importPath: "@/components/employee-shell",
      },
      {
        id: "correction-evidence-panel",
        label: "Correction Evidence · 44px actions",
        importPath: "@/components/correction-evidence-panel",
      },
      {
        id: "employee-attendance-home-card",
        label: "Employee Attendance Home Card · One daily action",
        importPath: "@/components/employee-attendance-home-card",
      },
      {
        id: "employee-attendance-verification-header",
        label: "Employee Attendance Verification Header · Mobile",
        importPath: "@/components/employee-attendance-verification-header",
      },
      {
        id: "employee-attendance-history",
        label: "Employee Attendance History · Sessions, evidence & corrections",
        importPath: "@/components/employee-attendance-history",
      },
      {
        id: "management-sidebar",
        label: "Management Sidebar · navigasi dan akun",
        importPath: "@/components/management-sidebar",
      },
      {
        id: "owner-mobile-navigation",
        label: "Owner Mobile Navigation · Six destinations",
        importPath: "@/components/management-sidebar",
      },
    ],
  },
  {
    id: "actions",
    label: "Actions",
    items: [
      {
        id: "accordion",
        label: "Accordion",
        importPath: "@/components/ui/accordion",
      },
      {
        id: "alert-dialog",
        label: "Alert Dialog",
        importPath: "@/components/ui/alert-dialog",
      },
      {
        id: "badge",
        label: "Status Badge · Pen",
        importPath: "@/components/ui/badge",
      },
      {
        id: "button",
        label: "Button · Pen foundation",
        importPath: "@/components/ui/button",
      },
      {
        id: "button-group",
        label: "Button Group",
        importPath: "@/components/ui/button-group",
      },
      { id: "toggle", label: "Toggle", importPath: "@/components/ui/toggle" },
      {
        id: "toggle-group",
        label: "Toggle Group",
        importPath: "@/components/ui/toggle-group",
      },
    ],
  },
  {
    id: "forms",
    label: "Forms",
    items: [
      {
        id: "calendar",
        label: "Calendar",
        importPath: "@/components/ui/calendar",
      },
      {
        id: "checkbox",
        label: "Checkbox",
        importPath: "@/components/ui/checkbox",
      },
      {
        id: "combobox",
        label: "Combobox",
        importPath: "@/components/ui/combobox",
      },
      { id: "field", label: "Field", importPath: "@/components/ui/field" },
      {
        id: "input",
        label: "Input · Pen control",
        importPath: "@/components/ui/input",
      },
      {
        id: "input-group",
        label: "Input Group",
        importPath: "@/components/ui/input-group",
      },
      {
        id: "input-otp",
        label: "Input OTP",
        importPath: "@/components/ui/input-otp",
      },
      { id: "label", label: "Label", importPath: "@/components/ui/label" },
      {
        id: "native-select",
        label: "Native Select",
        importPath: "@/components/ui/native-select",
      },
      {
        id: "radio-group",
        label: "Radio Group",
        importPath: "@/components/ui/radio-group",
      },
      { id: "select", label: "Select", importPath: "@/components/ui/select" },
      { id: "slider", label: "Slider", importPath: "@/components/ui/slider" },
      { id: "switch", label: "Switch", importPath: "@/components/ui/switch" },
      {
        id: "textarea",
        label: "Textarea",
        importPath: "@/components/ui/textarea",
      },
    ],
  },
  {
    id: "feedback",
    label: "Feedback",
    items: [
      { id: "alert", label: "Alert", importPath: "@/components/ui/alert" },
      { id: "empty", label: "Empty", importPath: "@/components/ui/empty" },
      { id: "kbd", label: "Kbd", importPath: "@/components/ui/kbd" },
      {
        id: "progress",
        label: "Progress",
        importPath: "@/components/ui/progress",
      },
      {
        id: "skeleton",
        label: "Skeleton",
        importPath: "@/components/ui/skeleton",
      },
      {
        id: "spinner",
        label: "Spinner",
        importPath: "@/components/ui/spinner",
      },
      { id: "sonner", label: "Sonner", importPath: "@/components/ui/sonner" },
    ],
  },
  {
    id: "overlays",
    label: "Overlays",
    items: [
      {
        id: "command",
        label: "Command",
        importPath: "@/components/ui/command",
      },
      {
        id: "context-menu",
        label: "Context Menu",
        importPath: "@/components/ui/context-menu",
      },
      { id: "dialog", label: "Dialog", importPath: "@/components/ui/dialog" },
      { id: "drawer", label: "Drawer", importPath: "@/components/ui/drawer" },
      {
        id: "dropdown-menu",
        label: "Dropdown Menu",
        importPath: "@/components/ui/dropdown-menu",
      },
      {
        id: "hover-card",
        label: "Hover Card",
        importPath: "@/components/ui/hover-card",
      },
      {
        id: "popover",
        label: "Popover",
        importPath: "@/components/ui/popover",
      },
      { id: "sheet", label: "Sheet", importPath: "@/components/ui/sheet" },
      {
        id: "tooltip",
        label: "Tooltip",
        importPath: "@/components/ui/tooltip",
      },
    ],
  },
  {
    id: "navigation",
    label: "Navigation",
    items: [
      {
        id: "breadcrumb",
        label: "Breadcrumb",
        importPath: "@/components/ui/breadcrumb",
      },
      {
        id: "menubar",
        label: "Menubar",
        importPath: "@/components/ui/menubar",
      },
      {
        id: "navigation-menu",
        label: "Navigation Menu",
        importPath: "@/components/ui/navigation-menu",
      },
      {
        id: "pagination",
        label: "Pagination",
        importPath: "@/components/ui/pagination",
      },
      {
        id: "sidebar",
        label: "Sidebar",
        importPath: "@/components/ui/sidebar",
      },
      {
        id: "tabs",
        label: "Tabs · keyboard panel focus",
        importPath: "@/components/ui/tabs",
      },
    ],
  },
  {
    id: "data-display",
    label: "Data Display",
    items: [
      {
        id: "aspect-ratio",
        label: "Aspect Ratio",
        importPath: "@/components/ui/aspect-ratio",
      },
      { id: "avatar", label: "Avatar", importPath: "@/components/ui/avatar" },
      {
        id: "card",
        label: "Surface Card · Pen",
        importPath: "@/components/ui/card",
      },
      {
        id: "carousel",
        label: "Carousel",
        importPath: "@/components/ui/carousel",
      },
      { id: "chart", label: "Chart", importPath: "@/components/ui/chart" },
      {
        id: "collapsible",
        label: "Collapsible",
        importPath: "@/components/ui/collapsible",
      },
      { id: "item", label: "Item", importPath: "@/components/ui/item" },
      {
        id: "scroll-area",
        label: "Scroll Area",
        importPath: "@/components/ui/scroll-area",
      },
      {
        id: "separator",
        label: "Separator",
        importPath: "@/components/ui/separator",
      },
      { id: "table", label: "Table", importPath: "@/components/ui/table" },
    ],
  },
  {
    id: "layout",
    label: "Layout",
    items: [
      {
        id: "direction",
        label: "Direction",
        importPath: "@/components/ui/direction",
      },
      {
        id: "resizable",
        label: "Resizable",
        importPath: "@/components/ui/resizable",
      },
    ],
  },
]
