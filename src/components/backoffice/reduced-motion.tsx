/** Put on any animated element (incl. shared Sheet/Dialog/Popover content). */
export const BACKOFFICE_MOTION_ATTR = "data-backoffice-motion"

/** Spread onto a component prop bag: `{...backofficeMotion}`. */
export const backofficeMotion = { [BACKOFFICE_MOTION_ATTR]: "" } as Record<
  string,
  string
>

/**
 * Under reduced motion, stop animations/transitions on marked elements and on
 * the portaled overlay that precedes a marked popup (shared ui primitives do
 * not expose a reduced-motion override).
 */
export const BACKOFFICE_REDUCED_MOTION_CSS = `@media (prefers-reduced-motion: reduce){[${BACKOFFICE_MOTION_ATTR}],[data-slot$='-overlay']:has(~ [${BACKOFFICE_MOTION_ATTR}]){animation:none!important;transition:none!important}}`

/** Rendered once by `BackofficePreviewShell`. */
export function BackofficeReducedMotion() {
  return (
    <style data-backoffice-reduced-motion="">
      {BACKOFFICE_REDUCED_MOTION_CSS}
    </style>
  )
}
