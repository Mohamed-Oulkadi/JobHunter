"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteWatcherAction,
  pollWatcherNowAction,
  updateWatcherAction,
} from "@/app/(workspace)/watchers/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Switch } from "@/components/ui/switch";
import type { JobWatcherRecord, WatcherSourceType } from "@/db/schema/watchers";
import type {
  JobWatcherSummary,
  PollWatcherResult,
} from "@/server/services/watcher.service";

interface WatchersPanelProps {
  watchers: JobWatcherSummary[];
  onAddClick: () => void;
  onEditClick: (watcher: JobWatcherSummary) => void;
  onWatcherUpdated: (watcher: JobWatcherRecord) => void;
  onWatcherDeleted: (watcherId: string) => void;
  onWatcherPolled: (result: PollWatcherResult) => void;
}

const SOURCE_LABELS: Record<WatcherSourceType, string> = {
  RSS_ATOM: "RSS / Atom",
  JSON_FEED: "JSON / ATS",
  CAREER_PAGE_HTML: "Career HTML",
};

const POLL_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

function formatPollTimestamp(value: Date | string | null): string {
  if (!value) return "Never polled";
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Never polled";
  return `${POLL_DATE_FORMATTER.format(parsed)} UTC`;
}

function formatInterval(minutes: number): string {
  if (minutes < 60) return `Every ${minutes}m`;
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "Daily" : `Every ${days}d`;
  }
  if (minutes % 60 === 0) {
    const hrs = minutes / 60;
    return `Every ${hrs}h`;
  }
  return `Every ${minutes}m`;
}

export function WatchersPanel({
  watchers,
  onAddClick,
  onEditClick,
  onWatcherUpdated,
  onWatcherDeleted,
  onWatcherPolled,
}: WatchersPanelProps) {
  const [pollingIds, setPollingIds] = useState<Record<string, boolean>>({});
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<JobWatcherSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handlePollNow(watcher: JobWatcherSummary) {
    setPollingIds((prev) => ({ ...prev, [watcher.id]: true }));
    const result = await pollWatcherNowAction(watcher.id);
    setPollingIds((prev) => ({ ...prev, [watcher.id]: false }));

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    onWatcherPolled(result.data);

    if (result.data.status === "ERROR") {
      toast.error(result.data.error ?? `Failed to poll "${watcher.name}".`);
      return;
    }

    const { fetchedCount, matchedCount, insertedCount } = result.data;
    toast.success(
      `Polled "${watcher.name}": ${fetchedCount} fetched, ${matchedCount} matched filters, +${insertedCount} new.`,
    );
  }

  async function handleToggleActive(watcher: JobWatcherSummary, nextActive: boolean) {
    setTogglingIds((prev) => ({ ...prev, [watcher.id]: true }));
    const result = await updateWatcherAction(watcher.id, {
      isActive: nextActive,
    });
    setTogglingIds((prev) => ({ ...prev, [watcher.id]: false }));

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    onWatcherUpdated(result.data);
    toast.success(
      nextActive
        ? `Resumed "${watcher.name}".`
        : `Paused "${watcher.name}".`,
    );
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const result = await deleteWatcherAction(deleteTarget.id);
    setDeleting(false);

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    toast.success(`Deleted watcher "${deleteTarget.name}".`);
    onWatcherDeleted(deleteTarget.id);
    setDeleteTarget(null);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="text-base font-semibold">
            Configured Watchers ({watchers.length})
          </CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Manage feed sources, keyword filters, and poll schedules.
          </p>
        </div>
        <Button size="sm" onClick={onAddClick}>
          <Plus className="size-4" />
          Add Watcher
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {watchers.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-muted/20 p-5 text-center">
            <p className="text-sm font-medium text-foreground">
              No feed watchers configured yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Add an RSS/Atom job feed, Greenhouse/Lever JSON API, or career page to automatically discover and score matching roles.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={onAddClick}
            >
              <Plus className="size-4" />
              Add Your First Watcher
            </Button>
          </div>
        ) : (
          watchers.map((watcher) => {
            const isPolling = Boolean(pollingIds[watcher.id]);
            const isToggling = Boolean(togglingIds[watcher.id]);

            return (
              <div
                key={watcher.id}
                className="rounded-lg border bg-card p-3.5 shadow-2xs transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-semibold text-foreground">
                        {watcher.name}
                      </h3>
                      <Badge variant="outline" className="text-[10px]">
                        {SOURCE_LABELS[watcher.sourceType]}
                      </Badge>
                      {watcher.newJobsCount > 0 ? (
                        <Badge className="bg-primary/15 text-primary border-primary/25 text-[10px]">
                          {watcher.newJobsCount} new
                        </Badge>
                      ) : null}
                    </div>
                    <a
                      href={watcher.feedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                      title={watcher.feedUrl}
                    >
                      <span className="truncate">{watcher.feedUrl}</span>
                      <ExternalLink className="size-3 shrink-0" />
                    </a>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Switch
                      aria-label={`Toggle ${watcher.name} active status`}
                      checked={watcher.isActive}
                      disabled={isToggling || isPolling}
                      onCheckedChange={(checked) =>
                        void handleToggleActive(watcher, checked)
                      }
                    />
                  </div>
                </div>

                {watcher.includeKeywords.length > 0 ||
                watcher.excludeKeywords.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {watcher.includeKeywords.map((kw) => (
                      <Badge
                        key={`inc-${kw}`}
                        variant="secondary"
                        className="text-[10px] font-normal"
                      >
                        +{kw}
                      </Badge>
                    ))}
                    {watcher.excludeKeywords.map((kw) => (
                      <Badge
                        key={`exc-${kw}`}
                        variant="outline"
                        className="border-destructive/30 text-[10px] font-normal text-destructive"
                      >
                        -{kw}
                      </Badge>
                    ))}
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    {watcher.lastStatus === "OK" ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px]"
                      >
                        <CheckCircle2 className="mr-1 size-3" />
                        OK
                      </Badge>
                    ) : watcher.lastStatus === "ERROR" ? (
                      <Badge
                        variant="outline"
                        title={watcher.lastError ?? "Last poll failed"}
                        className="border-destructive/40 bg-destructive/10 text-destructive text-[10px]"
                      >
                        <AlertCircle className="mr-1 size-3" />
                        ERROR
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">
                        <Clock className="mr-1 size-3" />
                        Never Run
                      </Badge>
                    )}
                    <span className="text-[11px]">
                      {formatInterval(watcher.pollIntervalMinutes)}
                    </span>
                    <span className="text-[11px]">
                      · {formatPollTimestamp(watcher.lastPolledAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={isPolling}
                      onClick={() => void handlePollNow(watcher)}
                    >
                      {isPolling ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="size-3.5" />
                      )}
                      Poll Now
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Edit ${watcher.name}`}
                      disabled={isPolling}
                      onClick={() => onEditClick(watcher)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Delete ${watcher.name}`}
                      className="text-muted-foreground hover:text-destructive"
                      disabled={isPolling}
                      onClick={() => setDeleteTarget(watcher)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>

                {watcher.lastStatus === "ERROR" && watcher.lastError ? (
                  <p className="mt-2 rounded bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
                    {watcher.lastError}
                  </p>
                ) : null}
              </div>
            );
          })
        )}
      </CardContent>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Watcher"
        description={`Remove "${deleteTarget?.name ?? ""}" and delete its unpromoted discovered jobs? Already promoted applications remain safely in your pipeline.`}
        confirmLabel="Delete Watcher"
        pending={deleting}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  );
}
