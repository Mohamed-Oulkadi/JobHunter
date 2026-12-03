import { Briefcase, CalendarClock, TrendingUp, Users } from "lucide-react";
import type { DashboardMetrics } from "@/server/services/metrics.service";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface KpiBarProps {
  metrics: DashboardMetrics;
  staleCount?: number;
  isFollowUpQueueOpen?: boolean;
  onFollowUpClick?: () => void;
}

export function KpiBar({
  metrics,
  staleCount = 0,
  isFollowUpQueueOpen = false,
  onFollowUpClick,
}: KpiBarProps) {
  const hasActionableFollowUps = metrics.followUpsDue > 0 || staleCount > 0;
  const followUpSubtitle =
    metrics.followUpsDue > 0 && staleCount > 0
      ? `${metrics.followUpsDue} due · ${staleCount} stale`
      : metrics.followUpsDue > 0
        ? "Overdue or due today"
        : staleCount > 0
          ? `${staleCount} stale needing outreach`
          : "All follow-ups up to date";

  const cards = [
    {
      id: "active-applications",
      label: "Active Applications",
      value: String(metrics.activeApplications),
      subtitle: `${metrics.totalApplications} total tracked`,
      icon: Briefcase,
      highlight: false,
      interactive: false,
    },
    {
      id: "interviews-in-progress",
      label: "Interviews in Progress",
      value: String(metrics.interviewsInProgress),
      subtitle: "Screening through final round",
      icon: Users,
      highlight: false,
      interactive: false,
    },
    {
      id: "follow-ups-due",
      label: "Follow-Ups Due",
      value: String(metrics.followUpsDue),
      subtitle: followUpSubtitle,
      icon: CalendarClock,
      highlight: hasActionableFollowUps,
      interactive: Boolean(onFollowUpClick && hasActionableFollowUps),
    },
    {
      id: "response-rate",
      label: "Response Rate %",
      value: `${metrics.responseRatePercent}%`,
      subtitle: `Across ${metrics.totalSubmitted} submitted`,
      icon: TrendingUp,
      highlight: false,
      interactive: false,
    },
  ] as const;

  return (
    <section
      aria-label="Key pipeline metrics"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        const inner = (
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1 text-left">
              <p className="text-xs font-medium text-muted-foreground">
                {card.label}
              </p>
              <p
                data-testid={`kpi-value-${card.id}`}
                className={cn(
                  "text-2xl font-semibold tracking-tight tabular-nums",
                  card.highlight && "text-amber-700 dark:text-amber-300",
                )}
              >
                {card.value}
              </p>
              <p className="text-xs text-muted-foreground">{card.subtitle}</p>
            </div>
            <div
              className={cn(
                "flex size-8 items-center justify-center rounded-md border bg-background text-muted-foreground",
                card.highlight &&
                  "border-amber-200 bg-amber-100/70 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
              )}
            >
              <Icon className="size-4" />
            </div>
          </CardContent>
        );

        return (
          <Card
            key={card.id}
            data-testid={`kpi-${card.id}`}
            className={cn(
              "shadow-2xs transition-colors",
              card.highlight &&
                "border-amber-300/80 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20",
              card.interactive &&
                isFollowUpQueueOpen &&
                "ring-2 ring-amber-400/60",
            )}
          >
            {card.interactive ? (
              <button
                type="button"
                onClick={onFollowUpClick}
                aria-expanded={isFollowUpQueueOpen}
                className="w-full cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {inner}
              </button>
            ) : (
              inner
            )}
          </Card>
        );
      })}
    </section>
  );
}
