"use client";

import { Popover } from "@base-ui/react/popover";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

function splitSpecEntry(entry: string): { label: string | null; value: string } {
  const idx = entry.indexOf(":");
  if (idx > 0 && idx < 28) {
    const label = entry.slice(0, idx).trim();
    const value = entry.slice(idx + 1).trim();
    if (label && value) {
      return { label, value };
    }
  }
  return { label: null, value: entry };
}

/**
 * Compact borderless "View" trigger that opens a popover dropdown
 * displaying the full untruncated specifications list.
 */
export function SpecTagsPopover({
  tags,
  className,
}: {
  tags: string[];
  className?: string;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        type="button"
        aria-label={`View specifications (${tags.length})`}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "group inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700 focus-visible:outline-none focus-visible:underline data-popup-open:text-sky-700",
          className,
        )}
      >
        <span>View</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 group-hover:text-sky-600 group-data-popup-open:rotate-180 group-data-popup-open:text-sky-600" />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner
          align="start"
          sideOffset={6}
          className="z-50 min-w-[240px] max-w-[360px]"
        >
          <Popover.Popup
            onClick={(e) => e.stopPropagation()}
            className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3 shadow-lg outline-none"
          >
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                Specifications
              </span>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                {tags.length}
              </span>
            </div>
            <ul className="max-h-60 space-y-1.5 overflow-y-auto text-left">
              {tags.map((tag, idx) => {
                const { label, value } = splitSpecEntry(tag);
                return (
                  <li
                    key={`${tag}-${idx}`}
                    className="flex items-start gap-1.5 rounded-lg bg-slate-50/75 px-2.5 py-1.5 text-[11.5px] leading-snug"
                  >
                    {label ? (
                      <div className="min-w-0 break-words">
                        <span className="font-semibold text-slate-600">
                          {label}:
                        </span>{" "}
                        <span className="font-mono text-slate-800">{value}</span>
                      </div>
                    ) : (
                      <span className="font-mono text-slate-800 break-words">
                        {value}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
