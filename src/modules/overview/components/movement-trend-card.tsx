"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { SurfaceSection } from "@/components/shared/page-palette";
import { cn } from "@/lib/utils";
import type { MovementTrendSeries } from "@/modules/overview/overview-helpers";

interface MovementTrendCardProps {
  trend: MovementTrendSeries;
  rangeLabel: string;
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 172;
const PAD_LEFT = 32;
const PAD_RIGHT = 12;
const PAD_TOP = 14;
const PAD_BOTTOM = 26;

/**
 * Interactive grouped SVG bar chart comparing Stock In vs Deploy Out over the selected date range.
 */
export function MovementTrendCard({ trend, rangeLabel }: MovementTrendCardProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = trend.buckets;
  const maxVal = Math.max(4, trend.maxCount);
  const niceMax =
    maxVal <= 5
      ? Math.max(4, maxVal)
      : maxVal <= 20
        ? Math.ceil(maxVal / 5) * 5
        : maxVal <= 100
          ? Math.ceil(maxVal / 20) * 20
          : Math.ceil(maxVal / 50) * 50;

  const plotWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const bucketWidth = buckets.length > 0 ? plotWidth / buckets.length : plotWidth;
  const barWidth = Math.max(4, Math.min(16, bucketWidth * 0.28));
  const barGap = Math.max(2, Math.min(4, barWidth * 0.28));

  const gridTicks = [0, Math.round(niceMax / 2), niceMax];
  const maxLabels = 7;
  const labelStride =
    buckets.length <= maxLabels
      ? 1
      : Math.ceil(buckets.length / maxLabels);

  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;
  const hasActivity = trend.totalIn > 0 || trend.totalOut > 0;

  return (
    <SurfaceSection
      title="Stock Movement Trend"
      icon={<BarChart3 className="h-3.5 w-3.5" />}
      actions={
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/70">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            In: <strong className="tabular-nums">{trend.totalIn}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700 ring-1 ring-inset ring-sky-200/70">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-secondary" />
            Out: <strong className="tabular-nums">{trend.totalOut}</strong>
          </span>
          <span className="hidden text-slate-400 sm:inline">· {rangeLabel}</span>
        </div>
      }
      bodyClassName="px-3.5 pt-2.5 pb-3 sm:px-4"
    >
      {!hasActivity ? (
        <div className="flex h-[172px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 text-center">
          <p className="text-xs font-medium text-slate-500">
            No Stock In or Deploy Out activity in {rangeLabel.toLowerCase()}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Change the date filter above or record a movement to see trends
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex min-h-5 items-center justify-between text-[11px] text-slate-500">
            {activeBucket ? (
              <div className="flex flex-wrap items-center gap-2 font-medium text-slate-700">
                <span>{activeBucket.label}</span>
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10.5px] text-emerald-700">
                  +{activeBucket.stockIn} In
                </span>
                <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10.5px] text-sky-700">
                  -{activeBucket.deployOut} Out
                </span>
              </div>
            ) : (
              <span className="text-slate-400">
                Hover a period to inspect Stock In vs. Deploy Out counts
              </span>
            )}
            <span className="hidden font-mono text-[10.5px] text-slate-400 sm:inline">
              {trend.granularity === "4h"
                ? "4h blocks"
                : trend.granularity === "day"
                  ? "Daily"
                  : trend.granularity === "week"
                    ? "Weekly"
                    : "Monthly"}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-[172px] w-full overflow-visible select-none"
            role="img"
            aria-label="Stock In versus Deploy Out movement trend chart"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {gridTicks.map((tick) => {
              const y = PAD_TOP + plotHeight - (tick / niceMax) * plotHeight;
              return (
                <g key={tick}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y2={y}
                    stroke={tick === 0 ? "#cbd5e1" : "#f1f5f9"}
                    strokeWidth={1}
                    strokeDasharray={tick === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={PAD_LEFT - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 font-mono text-[9.5px]"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {buckets.map((bucket, idx) => {
              const centerX = PAD_LEFT + idx * bucketWidth + bucketWidth / 2;
              const inHeight = (bucket.stockIn / niceMax) * plotHeight;
              const outHeight = (bucket.deployOut / niceMax) * plotHeight;
              const inY = PAD_TOP + plotHeight - inHeight;
              const outY = PAD_TOP + plotHeight - outHeight;
              const isHovered = hoveredIdx === idx;
              const showLabel =
                idx === 0 ||
                idx === buckets.length - 1 ||
                idx % labelStride === 0;

              return (
                <g
                  key={bucket.key}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  tabIndex={0}
                  className="cursor-pointer outline-none"
                >
                  <rect
                    x={PAD_LEFT + idx * bucketWidth}
                    y={PAD_TOP}
                    width={bucketWidth}
                    height={plotHeight}
                    rx={4}
                    className={cn(
                      "transition-colors",
                      isHovered ? "fill-slate-100/80" : "fill-transparent",
                    )}
                  />

                  {/* Stock In bar */}
                  <rect
                    x={centerX - barWidth - barGap / 2}
                    y={bucket.stockIn > 0 ? Math.min(inY, PAD_TOP + plotHeight - 3) : PAD_TOP + plotHeight}
                    width={barWidth}
                    height={bucket.stockIn > 0 ? Math.max(3, inHeight) : 0}
                    rx={2.5}
                    className={cn(
                      "transition-opacity",
                      isHovered ? "fill-emerald-600" : "fill-emerald-500/90",
                    )}
                  />

                  {/* Deploy Out bar */}
                  <rect
                    x={centerX + barGap / 2}
                    y={bucket.deployOut > 0 ? Math.min(outY, PAD_TOP + plotHeight - 3) : PAD_TOP + plotHeight}
                    width={barWidth}
                    height={bucket.deployOut > 0 ? Math.max(3, outHeight) : 0}
                    rx={2.5}
                    className={cn(
                      "transition-opacity",
                      isHovered ? "fill-[#021c3c]" : "fill-[#38a7c8]",
                    )}
                  />

                  {showLabel ? (
                    <text
                      x={centerX}
                      y={CHART_HEIGHT - 7}
                      textAnchor="middle"
                      className={cn(
                        "text-[9.5px]",
                        isHovered
                          ? "fill-slate-800 font-semibold"
                          : "fill-slate-400",
                      )}
                    >
                      {bucket.shortLabel}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </SurfaceSection>
  );
}
