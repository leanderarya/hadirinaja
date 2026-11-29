import { Input as InputPrimitive } from "@base-ui/react/input"
import type * as React from "react"

import { cn } from "@/lib/utils"

function Input({
  className,
  type,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & {
  size?: "sm" | "default" | "lg"
}) {
  return (
    <InputPrimitive
      type={type}
      data-size={size}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-[var(--radius-input)] border border-border bg-canvas px-3 py-1 text-sm outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground placeholder:text-text-tertiary focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-surface-disabled disabled:opacity-75 aria-invalid:border-danger-strong aria-invalid:ring-2 aria-invalid:ring-destructive/15 nexus:h-9 nexus:bg-surface nexus:text-[13px] nexus:transition-colors nexus:duration-150 nexus:ease-out nexus:placeholder:text-text-tertiary nexus:focus-visible:border-primary nexus:focus-visible:bg-surface nexus:focus-visible:ring-0 nexus:data-[size=sm]:h-8 nexus:data-[size=sm]:text-[12px] nexus:data-[size=lg]:h-10 nexus:data-[size=lg]:text-[14px]",
        className
      )}
      {...props}
    />
  )
}

export { Input }
