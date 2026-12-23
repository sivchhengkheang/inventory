"use client";

import Link from "next/link";
import { Boxes, ChevronRight } from "lucide-react";
import { SurfaceSection } from "@/components/shared/page-palette";
import type { CategoryStockBreakdown } from "@/modules/overview/overview.service";

const CATEGORY_COLORS = [
  "#021c3c",
  "#38a7c8",
  "#10b981",
  "#f59e0b",
  "#f16179",
  "#64748b",
];

interface CategoryDistributionCardProps {
  categories: CategoryStockBreakdown[];
}

/**
 * Compact HQ stock distribution across product categories (serialized vs. bulk).
 */
export function CategoryDistributionCard({
  categories,
}: CategoryDistributionCardProps) {
  const totalStock = categories.reduce((sum, c) => sum + c.totalCount, 0);
  const totalSerialized = categories.reduce(
    (sum, c) => sum + c.serializedCount,
    0,
  );
  const totalBulk = categories.reduce((sum, c) => sum + c.bulkCount, 0);

  return (
    <SurfaceSection
      title="By Category"
      icon={<Boxes className="h-3.5 w-3.5" />}
      count={totalStock.toLocaleString()}
      className="rounded-2xl border-slate-200/75 bg-white/95 shadow-[0_2px_12px_-4px_rgba(2,28,60,0.06)]"
      actions={
        <Link
          href="/inventory"
          className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-slate-500 transition-colors hover:text-sky-700"
        >
          <span>Stock</span>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        </Link>
      }
      bodyClassName="space-y-3 p-3.5 sm:p-4"
    >
      {categories.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-400">No HQ stock yet</p>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
              {categories.map((cat, idx) => {
                const pct =
                  totalStock > 0 ? (cat.totalCount / totalStock) * 100 : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={cat.key}
                    style={{
                      width: `${pct}%`,
                      backgroundColor:
                        CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
                    }}
                    title={`${cat.label}: ${cat.totalCount}`}
                    className="h-full transition-all first:rounded-l-full last:rounded-r-full"
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#38a7c8]" />
                S/N{" "}
                <strong className="font-semibold tabular-nums text-slate-700">
                  {totalSerialized.toLocaleString()}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                Bulk{" "}
                <strong className="font-semibold tabular-nums text-slate-700">
                  {totalBulk.toLocaleString()}
                </strong>
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
            {categories.map((cat, idx) => {
              const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
              const pct =
                totalStock > 0
                  ? Math.max(1, Math.round((cat.totalCount / totalStock) * 100))
                  : 0;
              return (
                <Link
                  key={cat.key}
                  href={`/inventory?category=${encodeURIComponent(cat.categoryCode)}`}
                  className="flex items-center justify-between gap-2 py-2 text-xs transition-colors first:pt-2 last:pb-0 hover:bg-slate-50/70"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate font-medium text-slate-800">
                      {cat.label}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {cat.serializedCount > 0 ? (
                      <span className="rounded-md bg-sky-50 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-sky-700 tabular-nums">
                        {cat.serializedCount} S/N
                      </span>
                    ) : null}
                    {cat.bulkCount > 0 ? (
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-slate-600 tabular-nums">
                        {cat.bulkCount} bulk
                      </span>
                    ) : null}
                    <span className="w-8 text-right font-mono text-[11px] font-semibold tabular-nums text-slate-600">
                      {pct}%
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </SurfaceSection>
  );
}
