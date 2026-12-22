"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type SortDirection = "asc" | "desc";

export function SortableTableHead({
  label,
  active,
  direction,
  onSort,
  align = "left",
  className,
  buttonClassName,
}: {
  label: string;
  active: boolean;
  direction: SortDirection;
  onSort: () => void;
  align?: "left" | "center" | "right";
  className?: string;
  buttonClassName?: string;
}) {
  return (
    <TableHead
      className={cn(
        align === "left" && "text-left",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className
      )}
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "inline-flex items-center justify-start gap-1 rounded px-0.5 py-0.5 text-[11px] font-medium normal-case tracking-normal transition-colors hover:bg-slate-200/50 hover:text-slate-900",
          active ? "text-sky-700" : "text-slate-500",
          buttonClassName
        )}
      >
        <span>{label}</span>
        {active ? (
          direction === "asc" ? (
            <ArrowUp className="h-3 w-3 shrink-0" />
          ) : (
            <ArrowDown className="h-3 w-3 shrink-0" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-50" />
        )}
      </button>
    </TableHead>
  );
}
