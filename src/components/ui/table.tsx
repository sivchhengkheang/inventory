"use client"

import * as React from "react"
import { cn } from "cn"

function Table({
  className,
  compact,
  ...props
}: React.ComponentProps<"table"> & { compact?: boolean }) {
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        data-slot="table"
        data-compact={compact ? "true" : undefined}
        className={cn("w-full table-auto caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn(
        "bg-slate-50/90 [&_tr]:border-b [&_tr]:border-slate-200/80 [&_tr]:hover:bg-transparent",
        className
      )}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "group/row border-b border-[#F1F5F9] bg-white/80 transition-colors hover:bg-[#F8FAFC] has-aria-expanded:bg-[#F8FAFC] data-[state=selected]:bg-sky-50/70",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-11 px-4 [[data-compact=true]_&:not(:first-child):not(:last-child)]:px-3.5 first:pl-5 last:pr-5 text-left align-middle text-xs font-semibold uppercase tracking-wider whitespace-nowrap text-slate-500 [&:has([role=checkbox])]:pr-3",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-4 py-3.5 [[data-compact=true]_&:not(:first-child):not(:last-child)]:px-3.5 [[data-compact=true]_&]:py-3 first:pl-5 last:pr-5 text-left text-[13px] tabular-nums align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-3",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
