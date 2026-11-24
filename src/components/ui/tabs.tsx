import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center gap-2 rounded-[12px] p-0 text-muted-foreground group-data-horizontal/tabs:h-11 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col group-data-vertical/tabs:rounded-[16px] data-[variant=line]:rounded-none nexus:gap-0.5 nexus:rounded-md nexus:bg-muted nexus:p-[3px] nexus:group-data-horizontal/tabs:h-8 nexus:data-[variant=line]:h-auto nexus:data-[variant=line]:w-full nexus:data-[variant=line]:justify-start nexus:data-[variant=line]:gap-6 nexus:data-[variant=line]:rounded-none nexus:data-[variant=line]:border-b nexus:data-[variant=line]:border-border nexus:data-[variant=line]:bg-transparent nexus:data-[variant=line]:p-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[12px] border border-border px-4 py-1 text-sm font-semibold whitespace-nowrap text-muted-foreground group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start group-data-vertical/tabs:rounded-[16px] group-data-vertical/tabs:px-3 group-data-vertical/tabs:py-1.5 hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 nexus:h-[26px] nexus:rounded-sm nexus:border-transparent nexus:px-2.5 nexus:text-xs nexus:font-medium nexus:group-data-[variant=line]/tabs-list:h-auto nexus:group-data-[variant=line]/tabs-list:flex-none nexus:group-data-[variant=line]/tabs-list:rounded-none nexus:group-data-[variant=line]/tabs-list:px-0 nexus:group-data-[variant=line]/tabs-list:pb-3 nexus:group-data-[variant=line]/tabs-list:text-[13px] nexus:group-data-[variant=line]/tabs-list:data-active:font-semibold nexus:group-data-[variant=line]/tabs-list:data-active:shadow-none nexus:group-data-[variant=line]/tabs-list:after:bottom-[-1px] nexus:group-data-[variant=line]/tabs-list:after:bg-primary nexus:transition-colors nexus:duration-150 nexus:[&_svg:not([class*='size-'])]:size-3.5",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent",
        "data-active:border-primary data-active:bg-brand-50 data-active:text-brand-700 nexus:data-active:border-transparent nexus:data-active:bg-surface nexus:data-active:text-foreground nexus:data-active:shadow-(--shadow-surface) dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn(
        "flex-1 text-sm outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring forced-colors:focus-visible:outline-[Highlight]",
        className
      )}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants }
