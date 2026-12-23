"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { MovementTrendSeries } from "@/modules/overview/overview-helpers";

interface MovementTrendCardProps {
  trend: MovementTrendSeries;
  rangeLabel: string;
}

const CHART_WIDTH = 600;
const CHART_HEIGHT = 148;
const PAD_LEFT = 28;
const PAD_RIGHT = 8;
const PAD_TOP = 10;
const PAD_BOTTOM = 22;

/**
 * Clean Stock In vs Deploy Out bar chart synced with the active date range.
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
  const barWidth = Math.max(4, Math.min(14, bucketWidth * 0.28));
  const barGap = Math.max(2, Math.min(4, barWidth * 0.25));

  const gridTicks = [0, Math.round(niceMax / 2), niceMax];
  const maxLabels = 7;
  const labelStride =
    buckets.length <= maxLabels ? 1 : Math.ceil(buckets.length / maxLabels);

  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;
  const hasActivity = trend.totalIn > 0 || trend.totalOut > 0;

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200/85 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-slate-900">
            Stock Movement
          </h3>
          <span className="text-[11px] text-slate-400">· {rangeLabel}</span>
        </div>

        <div className="flex items-center gap-3 text-[11px] tabular-nums">
          {activeBucket ? (
            <span className="font-mono text-[11px] font-medium text-slate-700">
              {activeBucket.label}: +{activeBucket.stockIn} / -{activeBucket.deployOut}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            In <strong className="font-semibold text-slate-900">{trend.totalIn}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-[#38a7c8]" />
            Out <strong className="font-semibold text-slate-900">{trend.totalOut}</strong>
          </span>
        </div>
      </div>

      <div className="px-4 py-3">
        {!hasActivity ? (
          <div className="flex h-[148px] items-center justify-center text-xs text-slate-400">
            No movements in {rangeLabel.toLowerCase()}
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-[148px] w-full overflow-visible select-none"
            role="img"
            aria-label="Stock In versus Deploy Out chart"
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
                idx === 0 || idx === buckets.length - 1 || idx % labelStride === 0;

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
                    rx={3}
                    className={cn(
                      "transition-colors",
                      isHovered ? "fill-slate-50" : "fill-transparent",
                    )}
                  />

                  <rect
                    x={centerX - barWidth - barGap / 2}
                    y={
                      bucket.stockIn > 0
                        ? Math.min(inY, PAD_TOP + plotHeight - 2)
                        : PAD_TOP + plotHeight
                    }
                    width={barWidth}
                    height={bucket.stockIn > 0 ? Math.max(2, inHeight) : 0}
                    rx={2}
                    className={
                      isHovered ? "fill-emerald-600" : "fill-emerald-500"
                    }
                  />

                  <rect
                    x={centerX + barGap / 2}
                    y={
                      bucket.deployOut > 0
                        ? Math.min(outY, PAD_TOP + plotHeight - 2)
                        : PAD_TOP + plotHeight
                    }
                    width={barWidth}
                    height={bucket.deployOut > 0 ? Math.max(2, outHeight) : 0}
                    rx={2}
                    className={
                      isHovered ? "fill-[#021c3c]" : "fill-[#38a7c8]"
                    }
                  />

                  {showLabel ? (
                    <text
                      x={centerX}
                      y={CHART_HEIGHT - 5}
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
        )}
      </div>
    </section>
  );
}
