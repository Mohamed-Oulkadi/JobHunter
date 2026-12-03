import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { listApplications } from "@/server/services/application.service";
import { getDashboardMetrics } from "@/server/services/metrics.service";
import { currentTimestampMs, todayIsoDate } from "@/server/services/helpers";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

function WorkspaceLoadingFallback() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-xl border bg-background"
          />
        ))}
      </div>
      <div className="h-20 animate-pulse rounded-xl border bg-background" />
      <div className="h-96 animate-pulse rounded-xl border bg-background" />
    </div>
  );
}

export default async function WorkspaceHomePage() {
  const session = await requireSession();
  const todayIso = todayIsoDate();
  const referenceNowMs = currentTimestampMs();

  const [metrics, applications] = await Promise.all([
    getDashboardMetrics(session.user.id, todayIso),
    listApplications(session.user.id, {
      sortBy: "boardOrder",
      sortOrder: "asc",
    }),
  ]);

  return (
    <Suspense fallback={<WorkspaceLoadingFallback />}>
      <WorkspaceShell
        initialApplications={applications}
        metrics={metrics}
        todayIso={todayIso}
        referenceNowMs={referenceNowMs}
      />
    </Suspense>
  );
}
