import Link from "next/link";
import type { AnalyticsRange } from "@/lib/validations/analytics.schema";
import type { SearchAnalytics } from "@/server/services/analytics.service";
import { cn } from "@/lib/utils";
import { AnalyticsKpiStrip } from "./analytics-kpi-strip";
import { AttributionCards } from "./attribution-cards";
import { ConversionFunnelCard } from "./conversion-funnel-card";
import { ResumePerformanceCard } from "./resume-performance-card";
import { StageBottlenecksCard } from "./stage-bottlenecks-card";
import { VelocityChartCard } from "./velocity-chart-card";

interface AnalyticsDashboardProps {
  analytics: SearchAnalytics;
}

const RANGE_OPTIONS: Array<{ value: AnalyticsRange; label: string }> = [
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "365d", label: "1 Year" },
  { value: "all", label: "All Time" },
];

export function AnalyticsDashboard({ analytics }: AnalyticsDashboardProps) {
  const windowDescription = analytics.cutoffDate
    ? `Cohort window: ${analytics.cutoffDate} to ${analytics.asOfDate}`
    : `All tracked applications through ${analytics.asOfDate}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Search Analytics & Funnel
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track conversion velocity, resume lift, referral impact, and stage bottlenecks.{" "}
            <span className="text-xs text-muted-foreground/80">
              ({windowDescription})
            </span>
          </p>
        </div>

        <nav
          aria-label="Analytics timeframe"
          className="inline-flex w-fit items-center rounded-lg border bg-muted/40 p-1"
        >
          {RANGE_OPTIONS.map((option) => {
            const isActive = analytics.range === option.value;
            return (
              <Link
                key={option.value}
                href={`/analytics?range=${option.value}`}
                data-testid={`range-tab-${option.value}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <AnalyticsKpiStrip summary={analytics.summary} />

      {analytics.summary.totalTrackedInRange === 0 && (
        <div
          data-testid="analytics-empty-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed bg-background p-4 text-sm"
        >
          <div className="space-y-0.5">
            <p className="font-medium text-foreground">
              No applications recorded in this timeframe
            </p>
            <p className="text-xs text-muted-foreground">
              Add applications in the Pipeline board or widen your timeframe filter.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {analytics.range !== "all" && (
              <Link
                href="/analytics?range=all"
                className="inline-flex h-8 items-center rounded-md border bg-background px-3 text-xs font-medium hover:bg-accent"
              >
                View All Time
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              Go to Pipeline
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ConversionFunnelCard funnel={analytics.funnel} />
        <VelocityChartCard buckets={analytics.weeklyVelocity} />
      </div>

      <AttributionCards
        referralBreakdown={analytics.referralBreakdown}
        matchScoreCorrelation={analytics.matchScoreCorrelation}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ResumePerformanceCard rows={analytics.resumePerformance} />
        <StageBottlenecksCard bottlenecks={analytics.stageBottlenecks} />
      </div>
    </div>
  );
}
