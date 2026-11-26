type PreviewEmployee = {
  id: string
  outletId: string
}

type PreviewPhotoType = "check_in" | "check_out"

function hash(text: string) {
  let value = 0
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) % 9973
  return value
}

/** Generated attendance-photo stand-in: abstract figure, outlet backdrop, no network. */
export function PreviewPhoto({
  employee,
  date,
  type,
  className,
}: {
  employee: PreviewEmployee
  date: string
  type: PreviewPhotoType
  className?: string
}) {
  const person = hash(employee.id)
  const shot = hash(`${employee.id}${date}${type}`)
  const hue = (person * 37) % 360
  const wall = employee.outletId === "utara" ? 32 : 200
  const shiftX = (shot % 14) - 7
  const shiftY = (shot % 9) - 4
  const light = type === "check_in" ? 88 : 80
  return (
    <svg
      aria-hidden="true"
      className={className}
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 160 120"
    >
      <rect fill={`hsl(${wall} 30% ${light}%)`} height="120" width="160" />
      <rect
        fill={`hsl(${wall} 22% ${light - 14}%)`}
        height="34"
        width="160"
        y="86"
      />
      <rect
        fill={`hsl(${wall} 25% ${light - 24}%)`}
        height="40"
        rx="3"
        width="34"
        x={type === "check_in" ? 116 : 10}
        y="22"
      />
      <g transform={`translate(${shiftX} ${shiftY})`}>
        <path
          d="M40 120 C42 92 58 82 80 82 C102 82 118 92 120 120 Z"
          fill={`hsl(${hue} 32% 42%)`}
        />
        <circle
          cx="80"
          cy="56"
          fill={`hsl(${(hue + 20) % 360} 18% 62%)`}
          r="22"
        />
        <path
          d="M58 52 C58 36 70 30 80 30 C92 30 102 36 102 52 C96 44 66 44 58 52 Z"
          fill={`hsl(${(hue + 200) % 360} 20% 28%)`}
        />
      </g>
    </svg>
  )
}
