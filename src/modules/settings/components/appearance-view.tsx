"use client";

import { useState } from "react";
import { Check, ChevronDown, LayoutGrid, Plus, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useLayoutStyle } from "@/components/layout/layout-style-provider";
import {
  CodePill,
  gridTableClassName,
  PageHeader,
  SurfaceSection,
  TableSection,
  rowActionClassName,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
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

  if (option.id === "macos") {
    return (
      <div className="relative overflow-hidden rounded-xl border border-[#e2e2e8] bg-[#ebebef] p-2">
        <div className="flex overflow-hidden rounded-lg border border-black/[0.06] bg-[#f5f5f7] shadow-[0_2px_8px_-4px_rgba(0,0,0,0.08)]">
          <div className="w-16 shrink-0 space-y-1.5 border-r border-[#ececf0] bg-white p-2">
            <div className="flex items-center gap-1 pb-0.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#18181b]" />
              <span className="h-1.5 w-7 rounded-sm bg-zinc-300" />
            </div>
            <div className="h-3 w-full rounded-md bg-[#f2f2f5]" />
            <div className="h-2 w-4/5 rounded-sm bg-zinc-200/70" />
            <div className="h-2 w-3/4 rounded-sm bg-zinc-200/60" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5 p-2">
            <div className="flex items-center justify-between gap-1.5 pb-0.5">
              <span className="h-2.5 w-12 rounded-sm bg-zinc-800/85" />
              <span className="h-3 w-9 rounded-md border border-[#e4e4e9] bg-white" />
            </div>
            <div className="grid grid-cols-2 gap-1">
              <div className="space-y-1 rounded-md border border-[#e6e6eb] bg-white p-1.5">
                <div className="flex items-center justify-between">
                  <span className="h-1.5 w-5 rounded-sm bg-zinc-300" />
                  <span className="h-2 w-4 rounded-sm bg-[#e8f8ee]" />
                </div>
                <div className="h-2 w-8 rounded-sm bg-zinc-800/80" />
              </div>
              <div className="space-y-1 rounded-md border border-[#e6e6eb] bg-white p-1.5">
                <div className="flex items-center justify-between">
                  <span className="h-1.5 w-5 rounded-sm bg-zinc-300" />
                  <span className="h-2 w-4 rounded-sm bg-[#feecef]" />
                </div>
                <div className="h-2 w-7 rounded-sm bg-zinc-800/80" />
              </div>
            </div>
            <div className="flex items-end gap-1 rounded-md border border-[#e6e6eb] bg-white p-1.5">
              <span className="h-2 flex-1 rounded-xs bg-emerald-500/80" />
              <span className="h-3.5 flex-1 rounded-xs bg-emerald-500/80" />
              <span className="h-2.5 flex-1 rounded-xs bg-zinc-200" />
              <span className="h-4 flex-1 rounded-xs bg-emerald-500/80" />
              <span className="h-2 flex-1 rounded-xs bg-zinc-200" />
            </div>
          </div>
        </div>
      </div>
    );
  }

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
  const [showPreview, setShowPreview] = useState(false);

  function handleSelect(nextStyle: LayoutStyle, label: string) {
    if (nextStyle === style) return;
    setStyle(nextStyle);
    toast.success(`Switched layout style to ${label}`);
  }

  const activeOption =
    LAYOUT_STYLE_OPTIONS.find((item) => item.id === style) ??
    LAYOUT_STYLE_OPTIONS[0];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Theme Style"
        badge={<StatusBadge value={activeOption.name} tone="blue" />}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8.5 gap-1.5 rounded-lg text-xs"
            onClick={() => setShowPreview((prev) => !prev)}
          >
            <Sparkles className="h-3.5 w-3.5 text-sky-600" />
            {showPreview ? "Hide Preview" : "Live Preview"}
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform",
                showPreview && "rotate-180",
              )}
            />
          </Button>
        }
      />

      <SurfaceSection
        title="Theme Presets"
        icon={<LayoutGrid className="h-4 w-4" />}
        count={LAYOUT_STYLE_OPTIONS.length}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                  "group flex cursor-pointer flex-col justify-between gap-4 rounded-xl border border-slate-200/85 bg-white p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-sky-400 ring-2 ring-sky-500"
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

                  <p className="text-xs leading-relaxed text-slate-500">
                    {option.tagline}
                  </p>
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

      {showPreview ? (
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
                value="Search serial, lab, item..."
                className="pl-8 text-xs text-slate-500"
              />
            </div>
          </>
        }
        filterBar={
          <ResponsiveFilterTabs
            value="ALL"
            onValueChange={() => {}}
            mobilePrefix="Filter"
            ariaLabel="Sample filter"
            options={[
              { value: "ALL", label: "All Items" },
              { value: "STOCK", label: "In Stock" },
              { value: "DEPLOYED", label: "Deployed" },
            ]}
          />
        }
      >
        <Table className={gridTableClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[24%]">Code</TableHead>
              <TableHead className="w-[36%]">Component</TableHead>
              <TableHead className="w-[22%]">Status</TableHead>
              <TableHead className="w-[18%] text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>
                <CodePill>MPC-101</CodePill>
              </TableCell>
              <TableCell className="truncate font-medium text-slate-900">
                KOOMPI Mini PC
              </TableCell>
              <TableCell>
                <StatusBadge value="DEPLOYED" />
              </TableCell>
              <TableCell className="text-right">
                <span className={rowActionClassName}>Inspect Unit</span>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>
                <CodePill>FIX2026_0001</CodePill>
              </TableCell>
              <TableCell className="truncate font-medium text-slate-900">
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
      ) : null}
    </div>
  );
}
