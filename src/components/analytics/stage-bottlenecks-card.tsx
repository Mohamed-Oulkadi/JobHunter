import { Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { StageBottleneckRow } from "@/server/services/analytics.service";
import { cn } from "@/lib/utils";

interface StageBottlenecksCardProps {
  bottlenecks: StageBottleneckRow[];
}

export function StageBottlenecksCard({
  bottlenecks,
}: StageBottlenecksCardProps) {
  let slowestStatus: StageBottleneckRow["status"] | null = null;
  let highestAvg = 0;

  for (const row of bottlenecks) {
    if (
      row.activeCount > 0 &&
      row.avgDaysInStage !== null &&
      row.avgDaysInStage > highestAvg
    ) {
      highestAvg = row.avgDaysInStage;
      slowestStatus = row.status;
    }
  }

  return (
    <Card data-testid="stage-bottlenecks-card">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-base">
          <Hourglass className="size-4 text-muted-foreground" />
          Active Stage Bottlenecks
        </CardTitle>
        <CardDescription className="mt-1">
          Average elapsed days in current stage across active pipeline roles.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {bottlenecks.map((row) => {
          const isBottleneck =
            slowestStatus !== null &&
            row.status === slowestStatus &&
            (row.avgDaysInStage ?? 0) >= 3;

          return (
            <div
              key={row.status}
              data-testid={`bottleneck-row-${row.status}`}
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3",
                isBottleneck &&
                  "border-amber-200 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20",
              )}
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">
                    {row.label}
                  </span>
                  <Badge variant="outline" className="text-[11px] tabular-nums">
                    {row.activeCount} active
                  </Badge>
                  {isBottleneck && (
                    <Badge variant="warning" className="text-[10px]">
                      Slowest stage
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {row.activeCount > 0 &&
                  row.longestCompanyName &&
                  row.maxDaysInStage !== null
                    ? `Longest wait: ${row.longestCompanyName} (${row.maxDaysInStage}d)`
                    : "No applications currently waiting in this stage"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-lg font-semibold tabular-nums text-foreground">
                  {row.avgDaysInStage !== null ? `${row.avgDaysInStage}d` : "—"}
                </p>
                <p className="text-[11px] text-muted-foreground">avg wait</p>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
