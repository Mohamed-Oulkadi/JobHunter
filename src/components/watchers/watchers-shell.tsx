"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { JobWatcherRecord } from "@/db/schema/watchers";
import type { DiscoveredJobsFilterStatus } from "@/lib/validations/watchers.schema";
import type {
  DiscoveredJobsInboxResult,
  JobWatcherSummary,
  PollWatcherResult,
} from "@/server/services/watcher.service";
import { DiscoveryInbox } from "./discovery-inbox";
import { WatcherFormDialog } from "./watcher-form-dialog";
import { WatchersPanel } from "./watchers-panel";

interface WatchersShellProps {
  initialWatchers: JobWatcherSummary[];
  initialInbox: DiscoveredJobsInboxResult;
}

export function WatchersShell({
  initialWatchers,
  initialInbox,
}: WatchersShellProps) {
  const router = useRouter();

  const [watchers, setWatchers] =
    useState<JobWatcherSummary[]>(initialWatchers);
  const [syncedWatchersSource, setSyncedWatchersSource] =
    useState<JobWatcherSummary[]>(initialWatchers);

  if (initialWatchers !== syncedWatchersSource) {
    setSyncedWatchersSource(initialWatchers);
    setWatchers(initialWatchers);
  }

  const [inbox, setInbox] = useState<DiscoveredJobsInboxResult>(initialInbox);
  const [syncedInboxSource, setSyncedInboxSource] =
    useState<DiscoveredJobsInboxResult>(initialInbox);

  if (initialInbox !== syncedInboxSource) {
    setSyncedInboxSource(initialInbox);
    setInbox(initialInbox);
  }

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingWatcher, setEditingWatcher] =
    useState<JobWatcherSummary | null>(null);

  function openCreateDialog() {
    setEditingWatcher(null);
    setDialogOpen(true);
  }

  function openEditDialog(watcher: JobWatcherSummary) {
    setEditingWatcher(watcher);
    setDialogOpen(true);
  }

  function handleWatcherSaved(saved: JobWatcherRecord, mode: "create" | "edit") {
    if (mode === "create") {
      setWatchers((prev) => [
        { ...saved, newJobsCount: 0, totalDiscoveredCount: 0 },
        ...prev,
      ]);
    } else {
      setWatchers((prev) =>
        prev.map((w) =>
          w.id === saved.id
            ? {
                ...saved,
                newJobsCount: w.newJobsCount,
                totalDiscoveredCount: w.totalDiscoveredCount,
              }
            : w,
        ),
      );
    }
    router.refresh();
  }

  function handleWatcherUpdated(updated: JobWatcherRecord) {
    setWatchers((prev) =>
      prev.map((w) =>
        w.id === updated.id
          ? {
              ...updated,
              newJobsCount: w.newJobsCount,
              totalDiscoveredCount: w.totalDiscoveredCount,
            }
          : w,
      ),
    );
    router.refresh();
  }

  function handleWatcherDeleted(watcherId: string) {
    setWatchers((prev) => prev.filter((w) => w.id !== watcherId));
    setInbox((prev) => {
      const removedNew = prev.jobs.filter(
        (j) => j.watcherId === watcherId && j.status === "NEW",
      ).length;
      return {
        ...prev,
        jobs: prev.jobs.filter((j) => j.watcherId !== watcherId),
        newCount: Math.max(0, prev.newCount - removedNew),
      };
    });
    router.refresh();
  }

  function handleWatcherPolled(result: PollWatcherResult) {
    setWatchers((prev) =>
      prev.map((w) =>
        w.id === result.watcher.id
          ? {
              ...result.watcher,
              newJobsCount: w.newJobsCount + result.insertedCount,
              totalDiscoveredCount: w.totalDiscoveredCount + result.insertedCount,
            }
          : w,
      ),
    );
    router.refresh();
  }

  function handleJobPromoted(jobId: string, applicationId: string) {
    setInbox((prev) => {
      const target = prev.jobs.find((j) => j.id === jobId);
      const wasNew = target?.status === "NEW";
      const nextJobs =
        prev.appliedFilter.status === "NEW"
          ? prev.jobs.filter((j) => j.id !== jobId)
          : prev.jobs.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    status: "PROMOTED" as const,
                    promotedApplicationId: applicationId,
                  }
                : j,
            );

      return {
        ...prev,
        jobs: nextJobs,
        newCount: wasNew ? Math.max(0, prev.newCount - 1) : prev.newCount,
      };
    });
    router.refresh();
  }

  function handleJobDismissed(jobId: string) {
    setInbox((prev) => {
      const target = prev.jobs.find((j) => j.id === jobId);
      const wasNew = target?.status === "NEW";
      const nextJobs =
        prev.appliedFilter.status === "NEW"
          ? prev.jobs.filter((j) => j.id !== jobId)
          : prev.jobs.map((j) =>
              j.id === jobId ? { ...j, status: "DISMISSED" as const } : j,
            );

      return {
        ...prev,
        jobs: nextJobs,
        newCount: wasNew ? Math.max(0, prev.newCount - 1) : prev.newCount,
      };
    });
    router.refresh();
  }

  function handleFiltersChange(next: {
    status: DiscoveredJobsFilterStatus;
    watcherId: string | null;
    minScore: number;
  }) {
    const params = new URLSearchParams();
    if (next.status !== "NEW") {
      params.set("status", next.status);
    }
    if (next.watcherId) {
      params.set("watcherId", next.watcherId);
    }
    if (next.minScore > 0) {
      params.set("minScore", String(next.minScore));
    }
    const qs = params.toString();
    router.push(qs ? `/watchers?${qs}` : "/watchers");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Job Watchers &amp; Discovery Inbox
        </h1>
        <p className="text-sm text-muted-foreground">
          Monitor public RSS/Atom feeds, Greenhouse/Lever endpoints, and career pages with automated Master Profile match scoring.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <DiscoveryInbox
            inbox={inbox}
            watchers={watchers}
            hasWatchers={watchers.length > 0}
            onJobPromoted={handleJobPromoted}
            onJobDismissed={handleJobDismissed}
            onFiltersChange={handleFiltersChange}
          />
        </div>

        <div className="lg:col-span-4">
          <WatchersPanel
            watchers={watchers}
            onAddClick={openCreateDialog}
            onEditClick={openEditDialog}
            onWatcherUpdated={handleWatcherUpdated}
            onWatcherDeleted={handleWatcherDeleted}
            onWatcherPolled={handleWatcherPolled}
          />
        </div>
      </div>

      <WatcherFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editingWatcher={editingWatcher}
        onSaved={handleWatcherSaved}
      />
    </div>
  );
}
