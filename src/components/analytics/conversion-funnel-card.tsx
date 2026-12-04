import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  AnalyticsFunnelStageKey,
  SearchAnalytics,
} from "@/server/services/analytics.service";
import { cn } from "@/lib/utils";

interface ConversionFunnelCardProps {
  funnel: SearchAnalytics["funnel"];
}

const STAGE_BAR_COLORS: Record<AnalyticsFunnelStageKey, string> = {
  SAVED: "bg-slate-400 dark:bg-slate-500",
  APPLIED: "bg-indigo-500 dark:bg-indigo-400",
  SCREENING: "bg-sky-500 dark:bg-sky-400",
  TECHNICAL_INTERVIEW: "bg-blue-600 dark:bg-blue-400",
  FINAL_ROUND: "bg-violet-600 dark:bg-violet-400",
  OFFER: "bg-emerald-600 dark:bg-emerald-400",
};

export function ConversionFunnelCard({ funnel }: ConversionFunnelCardProps) {
  const maxCount = Math.max(1, funnel.stages[0]?.count ?? 0);

  return (
    <Card data-testid="conversion-funnel-card">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Cumulative Stage Funnel</CardTitle>
            <CardDescription className="mt-1">
              Each stage includes every application that reached or progressed beyond it.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="tabular-nums">
              Rejected: {funnel.rejectedCount}
            </Badge>
            <Badge variant="outline" className="tabular-nums">
              Ghosted: {funnel.ghostedCount}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3.5">
        {funnel.stages.map((stage, index) => {
          const widthPercent =
            stage.count === 0
              ? 0
              : Math.max(4, Math.round((stage.count / maxCount) * 100));

          const conversionLabel =
            index === 0
              ? stage.count > 0
                ? "100% baseline"
                : "—"
              : `${stage.conversionFromPreviousPercent}% step`;

          return (
            <div key={stage.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">
                    {stage.label}
                  </span>
                  <span
                    data-testid={`funnel-count-${stage.key}`}
                    className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold tabular-nums text-foreground"
                  >
                    {stage.count}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  {stage.key !== "SAVED" && stage.key !== "APPLIED" && (
                    <span className="hidden sm:inline">
                      {stage.conversionFromAppliedPercent}% of applied ·
                    </span>
                  )}
                  <span
                    data-testid={`funnel-conversion-${stage.key}`}
                    className="font-medium text-foreground"
                  >
                    {conversionLabel}
                  </span>
                </div>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-muted/70">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    STAGE_BAR_COLORS[stage.key],
                  )}
                  style={{ width: `${widthPercent}%` }}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
