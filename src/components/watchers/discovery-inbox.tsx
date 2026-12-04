"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Radar,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  dismissDiscoveredJobAction,
  promoteDiscoveredJobAction,
} from "@/app/(workspace)/watchers/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WorkMode } from "@/db/schema/applications";
import type { DiscoveredJobsFilterStatus } from "@/lib/validations/watchers.schema";
import { cn } from "@/lib/utils";
import type {
  DiscoveredJobsInboxResult,
  DiscoveredJobWithWatcher,
  JobWatcherSummary,
} from "@/server/services/watcher.service";

interface DiscoveryInboxProps {
  inbox: DiscoveredJobsInboxResult;
  watchers: JobWatcherSummary[];
  hasWatchers: boolean;
  onJobPromoted: (jobId: string, applicationId: string) => void;
  onJobDismissed: (jobId: string) => void;
  onFiltersChange: (next: {
    status: DiscoveredJobsFilterStatus;
    watcherId: string | null;
    minScore: number;
  }) => void;
}

const STATUS_TABS: Array<{ value: DiscoveredJobsFilterStatus; label: string }> = [
  { value: "NEW", label: "New" },
  { value: "PROMOTED", label: "Promoted" },
  { value: "DISMISSED", label: "Dismissed" },
  { value: "ALL", label: "All" },
];

const WORK_MODE_LABELS: Record<WorkMode, string> = {
  REMOTE: "Remote",
  HYBRID: "Hybrid",
  ONSITE: "On-site",
};

const DISCOVERY_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function formatDiscoveryDate(value: Date | string): string {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return DISCOVERY_DATE_FORMATTER.format(parsed);
}

function getMatchScoreBadgeClass(score: number): string {
  if (score >= 75) {
    return "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
  }
  if (score >= 45) {
    return "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300";
  }
  return "border-border bg-muted text-muted-foreground";
}

export function DiscoveryInbox({
  inbox,
  watchers,
  hasWatchers,
  onJobPromoted,
  onJobDismissed,
  onFiltersChange,
}: DiscoveryInboxProps) {
  const router = useRouter();
  const [promotingIds, setPromotingIds] = useState<Record<string, boolean>>({});
  const [dismissingIds, setDismissingIds] = useState<Record<string, boolean>>({});

  async function handlePromote(job: DiscoveredJobWithWatcher) {
    setPromotingIds((prev) => ({ ...prev, [job.id]: true }));
    const result = await promoteDiscoveredJobAction(job.id);
    setPromotingIds((prev) => ({ ...prev, [job.id]: false }));

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    onJobPromoted(job.id, result.data.applicationId);

    const targetHref = `/?appId=${result.data.applicationId}`;
    toast.success(
      result.data.duplicate
        ? `Linked "${job.title}" to your existing pipeline card.`
        : `Promoted "${job.title}" to Saved.`,
      {
        action: {
          label: "Open in Pipeline",
          onClick: () => router.push(targetHref),
        },
      },
    );
  }

  async function handleDismiss(job: DiscoveredJobWithWatcher) {
    setDismissingIds((prev) => ({ ...prev, [job.id]: true }));
    const result = await dismissDiscoveredJobAction(job.id);
    setDismissingIds((prev) => ({ ...prev, [job.id]: false }));

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    onJobDismissed(job.id);
    toast.success(`Dismissed "${job.title}".`);
  }

  const { status, watcherId, minScore } = inbox.appliedFilter;

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Filter discovered jobs by status"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1"
          >
            {STATUS_TABS.map((tab) => {
              const isSelected = status === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() =>
                    onFiltersChange({ status: tab.value, watcherId, minScore })
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                    isSelected
                      ? "bg-background text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.value === "NEW" && inbox.newCount > 0 ? (
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[10px] font-semibold text-primary">
                      {inbox.newCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={watcherId ?? "ALL"}
              onValueChange={(value) =>
                onFiltersChange({
                  status,
                  watcherId: value === "ALL" ? null : value,
                  minScore,
                })
              }
            >
              <SelectTrigger
                aria-label="Filter by watcher"
                className="h-8 w-[180px] text-xs"
              >
                <SelectValue placeholder="All Watchers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Watchers</SelectItem>
                {watchers.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={String(minScore)}
              onValueChange={(value) =>
                onFiltersChange({
                  status,
                  watcherId,
                  minScore: Number(value),
                })
              }
            >
              <SelectTrigger
                aria-label="Filter by minimum match score"
                className="h-8 w-[140px] text-xs"
              >
                <SelectValue placeholder="All Scores" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">All Match %</SelectItem>
                <SelectItem value="40">40%+ Match</SelectItem>
                <SelectItem value="60">60%+ Match</SelectItem>
                <SelectItem value="75">75%+ Match</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Discovered Job Cards */}
      {inbox.jobs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Radar className="size-5" />
            </span>
            <h2 className="mt-3 text-base font-semibold text-foreground">
              {!hasWatchers
                ? "Configure a watcher to start discovering roles"
                : status === "NEW"
                  ? "Your discovery inbox is clear"
                  : "No discovered jobs match your filters"}
            </h2>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              {!hasWatchers
                ? "Add an RSS/Atom job feed, Greenhouse/Lever JSON endpoint, or career page in the panel on the right and click Poll Now."
                : "Try running Poll Now on an active watcher or adjusting the status, watcher, and match % filters above."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {inbox.jobs.map((job) => {
            const isPromoting = Boolean(promotingIds[job.id]);
            const isDismissing = Boolean(dismissingIds[job.id]);
            const busy = isPromoting || isDismissing;
            const visibleSkills = job.matchedSkills.slice(0, 5);
            const overflowSkillsCount = Math.max(
              0,
              job.matchedSkills.length - visibleSkills.length,
            );

            return (
              <Card
                key={job.id}
                className="transition-colors hover:border-primary/35"
              >
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-semibold",
                            getMatchScoreBadgeClass(job.matchScore),
                          )}
                        >
                          <Sparkles className="mr-1 size-3" />
                          {job.matchScore}% Match
                        </Badge>
                        <Badge variant="secondary" className="text-[11px]">
                          {job.watcherName}
                        </Badge>
                        {job.workMode ? (
                          <Badge variant="outline" className="text-[11px]">
                            {WORK_MODE_LABELS[job.workMode]}
                          </Badge>
                        ) : null}
                        {job.status === "PROMOTED" ? (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px]"
                          >
                            <CheckCircle2 className="mr-1 size-3" />
                            Promoted
                          </Badge>
                        ) : job.status === "DISMISSED" ? (
                          <Badge
                            variant="outline"
                            className="text-muted-foreground text-[11px]"
                          >
                            Dismissed
                          </Badge>
                        ) : null}
                      </div>

                      <div>
                        <h3 className="text-base font-semibold leading-snug text-foreground">
                          <a
                            href={job.jobUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 hover:text-primary hover:underline"
                          >
                            <span>{job.title}</span>
                            <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                          </a>
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-medium text-foreground/85">
                            <Building2 className="size-3.5" />
                            {job.companyName}
                          </span>
                          {job.location ? (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3.5" />
                              {job.location}
                            </span>
                          ) : null}
                          <span>
                            Discovered {formatDiscoveryDate(job.discoveredAt)}
                          </span>
                        </div>
                      </div>

                      {job.rawSnippet ? (
                        <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                          {job.rawSnippet}
                        </p>
                      ) : null}

                      {visibleSkills.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            Matched skills:
                          </span>
                          {visibleSkills.map((skill) => (
                            <Badge
                              key={skill}
                              variant="outline"
                              className="bg-background text-[11px] font-normal"
                            >
                              {skill}
                            </Badge>
                          ))}
                          {overflowSkillsCount > 0 ? (
                            <span className="text-[11px] text-muted-foreground">
                              +{overflowSkillsCount} more
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-row items-center gap-2 sm:flex-col sm:items-end">
                      {job.status === "PROMOTED" && job.promotedApplicationId ? (
                        <Link
                          href={`/?appId=${job.promotedApplicationId}`}
                          className={buttonVariants({
                            size: "sm",
                            variant: "outline",
                          })}
                        >
                          View in Pipeline
                          <ArrowRight className="size-3.5" />
                        </Link>
                      ) : (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => void handlePromote(job)}
                        >
                          {isPromoting ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <ArrowRight className="size-3.5" />
                          )}
                          Promote to Pipeline
                        </Button>
                      )}

                      {job.status === "NEW" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-foreground"
                          disabled={busy}
                          onClick={() => void handleDismiss(job)}
                        >
                          {isDismissing ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <X className="size-3.5" />
                          )}
                          Dismiss
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
