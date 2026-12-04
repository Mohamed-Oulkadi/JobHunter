import { Award, Clock, Send, TrendingUp } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { SearchAnalytics } from "@/server/services/analytics.service";

interface AnalyticsKpiStripProps {
  summary: SearchAnalytics["summary"];
}

export function AnalyticsKpiStrip({ summary }: AnalyticsKpiStripProps) {
  const cards = [
    {
      id: "total-applied",
      label: "Total Applied",
      value: String(summary.totalApplied),
      subtitle: `${summary.totalTrackedInRange} tracked incl. Saved`,
      icon: Send,
    },
    {
      id: "interview-rate",
      label: "Interview Rate %",
      value: `${summary.interviewRatePercent}%`,
      subtitle: `${summary.interviewsReachedCount} reached Screening+`,
      icon: TrendingUp,
    },
    {
      id: "offer-rate",
      label: "Offer Rate %",
      value: `${summary.offerRatePercent}%`,
      subtitle: `${summary.offersReachedCount} offer${summary.offersReachedCount === 1 ? "" : "s"} extended`,
      icon: Award,
    },
    {
      id: "avg-first-response",
      label: "Avg. Days to First Response",
      value:
        summary.avgDaysToFirstResponse !== null
          ? `${summary.avgDaysToFirstResponse}d`
          : "—",
      subtitle:
        summary.responseSampleSize > 0
          ? `Across ${summary.responseSampleSize} recorded response${summary.responseSampleSize === 1 ? "" : "s"}`
          : "No response events recorded yet",
      icon: Clock,
    },
  ] as const;

  return (
    <section
      aria-label="Analytics summary metrics"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.id}>
            <CardContent className="flex items-start justify-between p-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {card.label}
                </p>
                <p
                  data-testid={`analytics-kpi-${card.id}`}
                  className="text-2xl font-semibold tracking-tight tabular-nums"
                >
                  {card.value}
                </p>
                <p className="text-xs text-muted-foreground">{card.subtitle}</p>
              </div>
              <div className="flex size-8 items-center justify-center rounded-md border bg-background text-muted-foreground">
                <Icon className="size-4" />
              </div>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}
