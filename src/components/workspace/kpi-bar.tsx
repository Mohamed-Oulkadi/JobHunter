import { Briefcase, CalendarClock, TrendingUp, Users } from "lucide-react";
import type { DashboardMetrics } from "@/server/services/metrics.service";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface KpiBarProps {
  metrics: DashboardMetrics;
}

export function KpiBar({ metrics }: KpiBarProps) {
  const cards = [
    {
      id: "active-applications",
      label: "Active Applications",
      value: String(metrics.activeApplications),
      subtitle: `${metrics.totalApplications} total tracked`,
      icon: Briefcase,
      highlight: false,
    },
    {
      id: "interviews-in-progress",
      label: "Interviews in Progress",
      value: String(metrics.interviewsInProgress),
      subtitle: "Screening through final round",
      icon: Users,
      highlight: false,
    },
    {
      id: "follow-ups-due",
      label: "Follow-Ups Due",
      value: String(metrics.followUpsDue),
      subtitle:
        metrics.followUpsDue > 0
          ? "Overdue or due today"
          : "All follow-ups up to date",
      icon: CalendarClock,
      highlight: metrics.followUpsDue > 0,
    },
    {
      id: "response-rate",
      label: "Response Rate %",
      value: `${metrics.responseRatePercent}%`,
      subtitle: `Across ${metrics.totalSubmitted} submitted`,
      icon: TrendingUp,
      highlight: false,
    },
  ] as const;

  return (
    <section
      aria-label="Key pipeline metrics"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card
            key={card.id}
            data-testid={`kpi-${card.id}`}
            className={cn(
              "shadow-2xs transition-colors",
              card.highlight &&
                "border-amber-300/80 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20",
            )}
          >
            <CardContent className="flex items-start justify-between p-4">
              <div className="space-y-1">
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
          </Card>
        );
      })}
    </section>
  );
}
