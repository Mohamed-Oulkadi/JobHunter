"use client";

import { useMemo, useState } from "react";
import {
  BellRing,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Ghost,
  Loader2,
  MessageSquarePlus,
  PanelRightOpen,
  X,
} from "lucide-react";
import type { ActionableFollowUpItem } from "@/server/services/application.service";
import { STATUS_META } from "@/lib/workspace/constants";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";

interface FollowUpQueueProps {
  items: ActionableFollowUpItem[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onOpenApplication: (applicationId: string) => void;
  onLogFollowUp: (applicationId: string, note?: string | null) => Promise<void>;
  onMarkGhosted: (applicationId: string) => Promise<void>;
}

export function FollowUpQueue({
  items,
  isOpen,
  onToggleOpen,
  onOpenApplication,
  onLogFollowUp,
  onMarkGhosted,
}: FollowUpQueueProps) {
  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [pendingActionKey, setPendingActionKey] = useState<string | null>(null);
  const [ghostTarget, setGhostTarget] = useState<ActionableFollowUpItem | null>(
    null,
  );
  const [isGhostPending, setIsGhostPending] = useState(false);

  const summaryCounts = useMemo(() => {
    let due = 0;
    let stale = 0;
    for (const item of items) {
      if (item.reason === "STALE") stale += 1;
      else due += 1;
    }
    return { due, stale };
  }, [items]);

  if (items.length === 0) {
    return null;
  }

  const handleLogClick = async (applicationId: string) => {
    setPendingActionKey(`followup:${applicationId}`);
    try {
      const note =
        noteOpenId === applicationId && noteText.trim() ? noteText.trim() : null;
      await onLogFollowUp(applicationId, note);
      if (noteOpenId === applicationId) {
        setNoteOpenId(null);
        setNoteText("");
      }
    } finally {
      setPendingActionKey(null);
    }
  };

  const handleConfirmGhost = async () => {
    if (!ghostTarget) return;
    setIsGhostPending(true);
    try {
      await onMarkGhosted(ghostTarget.application.id);
      setGhostTarget(null);
    } finally {
      setIsGhostPending(false);
    }
  };

  return (
    <section
      id="needs-attention-queue"
      aria-label="Follow-up queue"
      data-testid="needs-attention-panel"
      className="rounded-xl border border-amber-300/70 bg-amber-50/35 shadow-2xs dark:border-amber-900/60 dark:bg-amber-950/15"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex size-6 items-center justify-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <BellRing className="size-3.5" />
          </span>
          <span className="text-sm font-semibold text-foreground">
            Needs Attention
          </span>
          <Badge variant="warning" className="tabular-nums">
            {items.length}
          </Badge>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {summaryCounts.due > 0
              ? `${summaryCounts.due} due`
              : null}
            {summaryCounts.due > 0 && summaryCounts.stale > 0 ? " · " : null}
            {summaryCounts.stale > 0
              ? `${summaryCounts.stale} stale`
              : null}
          </span>
        </button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onToggleOpen}
          className="h-7 px-2 text-xs text-muted-foreground"
        >
          {isOpen ? (
            <>
              Hide <ChevronUp className="size-3.5" />
            </>
          ) : (
            <>
              Review ({items.length}) <ChevronDown className="size-3.5" />
            </>
          )}
        </Button>
      </div>

      {isOpen ? (
        <div className="divide-y border-t border-amber-200/70 bg-background/95 dark:border-amber-900/40">
          {items.map((item) => {
            const app = item.application;
            const statusMeta = STATUS_META[app.status];
            const isFollowUpBusy = pendingActionKey === `followup:${app.id}`;
            const isNoteOpen = noteOpenId === app.id;

            const urgencyBadge =
              item.reason === "OVERDUE" ? (
                <Badge
                  variant="destructive"
                  className="bg-red-600/90 text-[11px] text-white tabular-nums"
                >
                  Overdue by {item.daysOverdue}d
                </Badge>
              ) : item.reason === "DUE_TODAY" ? (
                <Badge variant="warning" className="text-[11px]">
                  Follow-up due today
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-amber-300/80 bg-amber-50/70 text-[11px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                >
                  Stale · {item.daysSinceActivity}d inactive
                </Badge>
              );

            return (
              <div
                key={app.id}
                data-testid={`follow-up-row-${app.id}`}
                className="flex flex-col gap-2 px-4 py-3"
              >
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {app.companyName}
                      </span>
                      <span className="truncate text-sm text-muted-foreground">
                        {app.roleTitle}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn("text-[11px]", statusMeta.badgeClass)}
                      >
                        {statusMeta.label}
                      </Badge>
                      <span data-testid={`follow-up-reason-${app.id}`}>
                        {urgencyBadge}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isFollowUpBusy}
                      onClick={() => handleLogClick(app.id)}
                      data-testid={`log-followup-btn-${app.id}`}
                      className="h-8 text-xs"
                    >
                      {isFollowUpBusy ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <CalendarPlus className="size-3.5" />
                      )}
                      Log Follow-Up (+7d)
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (isNoteOpen) {
                          setNoteOpenId(null);
                          setNoteText("");
                        } else {
                          setNoteOpenId(app.id);
                          setNoteText("");
                        }
                      }}
                      title="Attach an optional outreach note"
                      className="h-8 px-2.5 text-xs"
                    >
                      {isNoteOpen ? (
                        <X className="size-3.5" />
                      ) : (
                        <MessageSquarePlus className="size-3.5" />
                      )}
                      <span className="sr-only sm:not-sr-only">
                        {isNoteOpen ? "Cancel note" : "Note"}
                      </span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isFollowUpBusy}
                      onClick={() => setGhostTarget(item)}
                      data-testid={`mark-ghosted-btn-${app.id}`}
                      className="h-8 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <Ghost className="size-3.5" />
                      Mark Ghosted
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpenApplication(app.id)}
                      data-testid={`open-followup-app-${app.id}`}
                      className="h-8 text-xs"
                    >
                      <PanelRightOpen className="size-3.5" />
                      Open
                    </Button>
                  </div>
                </div>

                {isNoteOpen ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2">
                    <Input
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleLogClick(app.id);
                        }
                      }}
                      placeholder={`Optional follow-up note for ${app.companyName} (e.g., Emailed recruiter)...`}
                      className="h-8 flex-1 bg-background text-xs"
                      maxLength={2000}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={isFollowUpBusy}
                      onClick={() => handleLogClick(app.id)}
                      className="h-8 text-xs"
                    >
                      Save & Snooze +7d
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      <ConfirmDialog
        open={ghostTarget !== null}
        onOpenChange={(open) => {
          if (!open) setGhostTarget(null);
        }}
        title="Mark application as Ghosted?"
        description={`Move ${ghostTarget?.application.companyName ?? ""} (${ghostTarget?.application.roleTitle ?? ""}) to Ghosted, clear its follow-up reminder, and log a timeline note?`}
        confirmLabel="Mark Ghosted"
        variant="destructive"
        pending={isGhostPending}
        onConfirm={handleConfirmGhost}
      />
    </section>
  );
}
