import { createFileRoute, redirect } from "@tanstack/react-router"

import { ApprovalsPage } from "./-approvals-page"
import { validateApprovalsSearch } from "./-approvals-search"

export const Route = createFileRoute("/approvals")({
  validateSearch: validateApprovalsSearch,
  // Retired: the approval center is now Perlu ditindak. The component stays
  // in the tree for the offline DEV preview until T2 replaces it.
  beforeLoad: () => {
    throw redirect({ to: "/perlu-ditindak", replace: true })
  },
  component: ApprovalsPage,
})
