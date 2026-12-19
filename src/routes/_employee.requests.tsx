import { createFileRoute } from "@tanstack/react-router"
import { requestsSearch } from "./-employee-requests/-data"
import { RequestsPageView } from "./-employee-requests/-page"

export const Route = createFileRoute("/_employee/requests")({
  validateSearch: requestsSearch,
  component: RequestsRouteComponent,
})

function RequestsRouteComponent() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return <RequestsPageView navigate={navigate} search={search} />
}
