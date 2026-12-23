"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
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
 * Clean HQ stock breakdown by category separating serialized vs bulk quantities.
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
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200/85 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-slate-900">Categories</h3>
          <span className="text-[11px] tabular-nums text-slate-400">
            {totalSerialized.toLocaleString()} S/N ·{" "}
            {totalBulk.toLocaleString()} bulk
          </span>
        </div>
        <Link
          href="/inventory"
          className="inline-flex items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700"
        >
          <span>Stock</span>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        </Link>
      </div>

      <div className="p-4">
        {categories.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No HQ stock</p>
        ) : (
          <div className="space-y-3">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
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
                    className="h-full"
                  />
                );
              })}
            </div>

            <div className="divide-y divide-slate-100">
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
                    className="flex items-center justify-between gap-2 py-2 text-xs transition-colors first:pt-1 last:pb-0 hover:bg-slate-50/70"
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

                    <div className="flex shrink-0 items-center gap-2.5 text-[11px] tabular-nums">
                      <span className="text-slate-500">
                        {cat.serializedCount > 0 && cat.bulkCount > 0
                          ? `${cat.serializedCount} S/N · ${cat.bulkCount} bulk`
                          : cat.serializedCount > 0
                            ? `${cat.serializedCount} S/N`
                            : `${cat.bulkCount} bulk`}
                      </span>
                      <span className="w-7 text-right font-mono font-medium text-slate-700">
                        {pct}%
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
