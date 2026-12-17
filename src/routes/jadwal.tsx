import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { jadwalSearch } from "./jadwal/-adapter"
import { JadwalPage } from "./jadwal/-page"

function JadwalRouteComponent() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: "/jadwal" })

  return (
    <JadwalPage
      onSearchChange={(next) => {
        void navigate({
          search: next,
          replace: true,
        })
      }}
      search={search}
    />
  )
}

export const Route = createFileRoute("/jadwal")({
  head: () => ({ meta: [{ title: "Jadwal | HadirinAja" }] }),
  validateSearch: jadwalSearch,
  component: JadwalRouteComponent,
})
