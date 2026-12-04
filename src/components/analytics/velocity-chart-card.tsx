"use client";

import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { WeeklyVelocityBucket } from "@/server/services/analytics.service";

interface VelocityChartCardProps {
  buckets: WeeklyVelocityBucket[];
}

const CHART_WIDTH = 720;
const CHART_HEIGHT = 248;
const MARGIN = { top: 18, right: 16, bottom: 38, left: 36 };
const PLOT_WIDTH = CHART_WIDTH - MARGIN.left - MARGIN.right;
const PLOT_HEIGHT = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;

export function VelocityChartCard({ buckets }: VelocityChartCardProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const rawMax = buckets.reduce(
    (max, b) => Math.max(max, b.applicationsSubmitted, b.interviewsScheduled),
    0,
  );
  const yAxisMax = Math.max(4, Math.ceil(rawMax / 4) * 4);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) =>
    Math.round(yAxisMax * ratio),
  );

  const slotWidth = buckets.length > 0 ? PLOT_WIDTH / buckets.length : PLOT_WIDTH;
  const barWidth = Math.min(18, Math.max(8, Math.floor((slotWidth - 14) / 2)));
  const activeBucket =
    hoveredIndex !== null ? (buckets[hoveredIndex] ?? null) : null;

  const totalSubmissions12w = buckets.reduce(
    (sum, b) => sum + b.applicationsSubmitted,
    0,
  );
  const totalInterviews12w = buckets.reduce(
    (sum, b) => sum + b.interviewsScheduled,
    0,
  );

  return (
    <Card data-testid="velocity-chart-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              12-Week Search Velocity
            </CardTitle>
            <CardDescription className="mt-1">
              Weekly applications submitted vs. interview events scheduled.
            </CardDescription>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span className="size-2.5 rounded-xs bg-indigo-500" />
              Applied ({totalSubmissions12w})
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span className="size-2.5 rounded-xs bg-emerald-500" />
              Interviews ({totalInterviews12w})
            </span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          data-testid="velocity-tooltip-banner"
          className="flex min-h-8 items-center justify-between rounded-md border bg-muted/40 px-3 py-1.5 text-xs"
        >
          {activeBucket ? (
            <>
              <span className="font-medium text-foreground">
                Week of {activeBucket.weekStart} to {activeBucket.weekEnd}
              </span>
              <span className="tabular-nums text-muted-foreground">
                <strong className="text-indigo-600 dark:text-indigo-400">
                  {activeBucket.applicationsSubmitted}
                </strong>{" "}
                submitted ·{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {activeBucket.interviewsScheduled}
                </strong>{" "}
                interviews
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">
              Hover or focus any week column to inspect weekly breakdown.
            </span>
          )}
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-auto w-full min-w-[500px] select-none"
            role="img"
            aria-label="12-week applications submitted and interviews scheduled bar chart"
          >
            {/* Horizontal gridlines & Y-axis labels */}
            {yTicks.map((tick) => {
              const y =
                MARGIN.top +
                PLOT_HEIGHT -
                (tick / yAxisMax) * PLOT_HEIGHT;
              return (
                <g key={tick}>
                  <line
                    x1={MARGIN.left}
                    y1={y}
                    x2={CHART_WIDTH - MARGIN.right}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={tick === 0 ? 0.25 : 0.1}
                    strokeDasharray={tick === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={MARGIN.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-muted-foreground text-[11px] tabular-nums"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Weekly paired bars */}
            {buckets.map((bucket, index) => {
              const slotX = MARGIN.left + index * slotWidth;
              const centerX = slotX + slotWidth / 2;
              const appliedHeight =
                (bucket.applicationsSubmitted / yAxisMax) * PLOT_HEIGHT;
              const interviewHeight =
                (bucket.interviewsScheduled / yAxisMax) * PLOT_HEIGHT;
              const appliedY = MARGIN.top + PLOT_HEIGHT - appliedHeight;
              const interviewY = MARGIN.top + PLOT_HEIGHT - interviewHeight;
              const isActive = hoveredIndex === index;

              return (
                <g
                  key={bucket.weekStart}
                  tabIndex={0}
                  aria-label={`Week of ${bucket.weekStart}: ${bucket.applicationsSubmitted} applications submitted, ${bucket.interviewsScheduled} interviews scheduled`}
                  className="cursor-pointer outline-none"
                  onMouseEnter={() => setHoveredIndex(index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onFocus={() => setHoveredIndex(index)}
                  onBlur={() => setHoveredIndex(null)}
                >
                  <rect
                    x={slotX + 2}
                    y={MARGIN.top}
                    width={Math.max(10, slotWidth - 4)}
                    height={PLOT_HEIGHT}
                    rx={6}
                    fill="currentColor"
                    fillOpacity={isActive ? 0.07 : 0}
                  />

                  <rect
                    x={centerX - barWidth - 1}
                    y={appliedY}
                    width={barWidth}
                    height={Math.max(0, appliedHeight)}
                    rx={3}
                    fill="#6366f1"
                    fillOpacity={isActive ? 1 : 0.88}
                  />

                  <rect
                    x={centerX + 1}
                    y={interviewY}
                    width={barWidth}
                    height={Math.max(0, interviewHeight)}
                    rx={3}
                    fill="#10b981"
                    fillOpacity={isActive ? 1 : 0.9}
                  />

                  <text
                    x={centerX}
                    y={CHART_HEIGHT - 12}
                    textAnchor="middle"
                    className={
                      isActive
                        ? "fill-foreground text-[10px] font-semibold"
                        : "fill-muted-foreground text-[10px]"
                    }
                  >
                    {bucket.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </CardContent>
    </Card>
  );
}
