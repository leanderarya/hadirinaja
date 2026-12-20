import type * as React from "react"

// Hand-traced from public/brand/logo-icon.png (664x800, pin bbox 614x750).
export function Logo(props: React.ComponentProps<"svg">) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      // Auto width lands on fractional pixels; clipping would shave the pin edge.
      overflow="visible"
      viewBox="0 0 614 751"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path
        d="M307 0A307 307 0 0 1 614 307C603.6 481 469.3 619.4 347.7 733.5A58 58 0 0 1 266.3 733.5C144.7 619.4 10.4 481 0 307A307 307 0 0 1 307 0Z"
        fill="var(--logo-mark)"
      />
      <path
        d="M151.1 161.7H240V295.1H317.4C379.9 220 455.2 151.9 545.4 113.5A307 307 0 0 1 569.9 148.5C479.5 210.7 411.1 293.2 356.5 383.8H240V517H217.1A66 66 0 0 1 151.1 451Z"
        fill="var(--logo-cutout)"
      />
      <path
        d="M462.9 293V451A66 66 0 0 1 396.9 517H374.5V421.1C400 376 428.7 332.2 462.9 293Z"
        fill="var(--logo-cutout)"
      />
    </svg>
  )
}

export function BrandLockup() {
  return (
    <div className="flex items-center gap-3">
      <Logo className="h-10 w-auto shrink-0" />
      <p className="text-label text-muted-foreground">HadirinAja</p>
    </div>
  )
}
