"use client";

import { Check, LayoutGrid, Plus, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useLayoutStyle } from "@/components/layout/layout-style-provider";
import {
  CodePill,
  PageHeader,
  SurfaceSection,
  TableSection,
  filterPillClassName,
  rowActionClassName,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LAYOUT_STYLE_OPTIONS, type LayoutStyle } from "@/lib/layout-style";
import { cn } from "@/lib/utils";

function StyleWireframePreview({
  option,
}: {
  option: (typeof LAYOUT_STYLE_OPTIONS)[number];
}) {
  const { preview } = option;

  return (
    <div
      className={cn(
        "relative overflow-hidden border p-3 transition-colors",
        preview.radiusClass,
      )}
      style={{
        backgroundColor: preview.canvas,
        borderColor: preview.border,
      }}
    >
      <div className="flex gap-2.5">
        {/* Mini Sidebar */}
        <div
          className={cn(
            "w-16 shrink-0 space-y-1.5 border p-2",
            preview.radiusClass,
          )}
          style={{
            backgroundColor: preview.sidebar,
            borderColor: preview.border,
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="h-3.5 w-3.5 shrink-0 rounded-sm"
              style={{ backgroundColor: preview.primary }}
            />
            <span className="h-2 w-7 rounded-sm bg-slate-300" />
          </div>
          <div
            className={cn("h-3 w-full", preview.radiusClass)}
            style={{ backgroundColor: preview.muted }}
          />
          <div className="h-2.5 w-4/5 rounded-sm bg-slate-200" />
          <div className="h-2.5 w-3/4 rounded-sm bg-slate-200" />
        </div>

        {/* Mini Main Area */}
        <div className="min-w-0 flex-1 space-y-2">
          {/* Mini Header */}
          <div
            className={cn(
              "flex items-center justify-between border px-2 py-1.5",
              preview.radiusClass,
              preview.shadowClass,
            )}
            style={{
              backgroundColor: preview.surface,
              borderColor: preview.border,
            }}
          >
            <span className="h-2 w-14 rounded-sm bg-slate-300" />
            <span
              className={cn("h-3.5 w-10", preview.radiusClass)}
              style={{ backgroundColor: preview.primary }}
            />
          </div>

          {/* Mini Cards / Table */}
          <div
            className={cn(
              "space-y-1.5 border p-2",
              preview.radiusClass,
              preview.shadowClass,
            )}
            style={{
              backgroundColor: preview.surface,
              borderColor: preview.border,
            }}
          >
            <div className="flex items-center justify-between">
              <span className="h-2 w-12 rounded-sm bg-slate-300" />
              <span className="h-2 w-6 rounded-sm bg-emerald-200" />
            </div>
            <div className="h-2 w-full rounded-sm bg-slate-100" />
            <div className="h-2 w-4/5 rounded-sm bg-slate-100" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppearanceView() {
  const { style, setStyle } = useLayoutStyle();

  function handleSelect(nextStyle: LayoutStyle, label: string) {
    if (nextStyle === style) return;
    setStyle(nextStyle);
    toast.success(`Switched layout style to ${label}`);
  }

  const activeOption =
    LAYOUT_STYLE_OPTIONS.find((item) => item.id === style) ??
    LAYOUT_STYLE_OPTIONS[0];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Theme Style"
        subtitle="Pick how the app looks"
        badge={<StatusBadge value={activeOption.name} tone="blue" />}
      />

      <SurfaceSection
        title="Theme Presets"
        icon={<LayoutGrid className="h-4 w-4" />}
        count={LAYOUT_STYLE_OPTIONS.length}
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {LAYOUT_STYLE_OPTIONS.map((option) => {
            const active = option.id === style;
            return (
              <div
                key={option.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelect(option.id, option.name)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelect(option.id, option.name);
                  }
                }}
                aria-pressed={active}
                data-style-option={option.id}
                className={cn(
                  "clay-surface group flex cursor-pointer flex-col justify-between gap-4 border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "ring-2 ring-sky-500 border-sky-400"
                    : "hover:border-slate-300",
                )}
              >
                <div className="space-y-3">
                  <StyleWireframePreview option={option} />

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold text-slate-900">
                          {option.name}
                        </h4>
                        {option.badge ? (
                          <StatusBadge value={option.badge} tone="blue" />
                        ) : null}
                      </div>
                      <p className="text-xs font-medium text-slate-500">
                        {option.tagline}
                      </p>
                    </div>

                    {active ? (
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    ) : null}
                  </div>

                  <p className="text-[13px] leading-relaxed text-slate-600">
                    {option.description}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {option.highlights.map((tag) => (
                      <span
                        key={tag}
                        className="ui-count-chip inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    className="w-full"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelect(option.id, option.name);
                    }}
                  >
                    {active ? "Active Style" : `Switch to ${option.name}`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </SurfaceSection>

      <TableSection
        title="Live Component Preview"
        icon={<Sparkles className="h-4 w-4" />}
        description={`Rendering in ${activeOption.name}`}
        commandBar={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm">
                <Plus className="h-3.5 w-3.5" />
                Primary Action
              </Button>
              <Button size="sm" variant="outline">
                Secondary Outline
              </Button>
              <Button size="sm" variant="secondary">
                Muted Control
              </Button>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                readOnly
                value="Search serial, lab, SKU..."
                className="pl-8 text-xs text-slate-500"
              />
            </div>
          </>
        }
        filterBar={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={filterPillClassName(true)}>
              All Items
            </button>
            <button type="button" className={filterPillClassName(false)}>
              In Stock
            </button>
            <button type="button" className={filterPillClassName(false)}>
              Deployed
            </button>
          </div>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12 text-center">No.</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Component</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="text-center font-mono text-xs text-slate-400 tabular-nums">
                1
              </TableCell>
              <TableCell>
                <CodePill>MPC-101</CodePill>
              </TableCell>
              <TableCell className="font-medium text-slate-900">
                Mini_PC
              </TableCell>
              <TableCell>
                <StatusBadge value="DEPLOYED" />
              </TableCell>
              <TableCell className="text-right">
                <span className={rowActionClassName}>Inspect Unit</span>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="text-center font-mono text-xs text-slate-400 tabular-nums">
                2
              </TableCell>
              <TableCell>
                <CodePill>SRV-261204-YGGT</CodePill>
              </TableCell>
              <TableCell className="font-medium text-slate-900">
                22-inch IPS Monitor
              </TableCell>
              <TableCell>
                <StatusBadge value="IN_REPAIR" />
              </TableCell>
              <TableCell className="text-right">
                <span className={rowActionClassName}>View Ticket</span>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableSection>
    </div>
  );
}
