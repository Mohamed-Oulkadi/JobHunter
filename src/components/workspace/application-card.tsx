"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  Calendar,
  GripVertical,
  MapPin,
  Star,
  UserCheck,
} from "lucide-react";
import {
  WORK_MODE_META,
  formatIsoCalendarDate,
  getApplicationWarning,
  getMatchScoreMeta,
} from "@/lib/workspace/constants";
import type { JobApplicationListItem } from "@/server/services/application.service";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

interface ApplicationCardVisualProps {
  application: JobApplicationListItem;
  todayIso: string;
  referenceNowMs: number;
  isSelected?: boolean;
  isDragging?: boolean;
  isOverlay?: boolean;
}

export function PriorityStars({ rating }: { rating: number }) {
  return (
    <div
      className="inline-flex items-center gap-0.5"
      aria-label={`Priority ${rating} of 5`}
      title={`Priority ${rating}/5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn(
            "size-3",
            n <= rating
              ? "fill-amber-400 text-amber-500"
              : "text-muted-foreground/30",
          )}
        />
      ))}
    </div>
  );
}

function CardBodyDetails({
  application,
  todayIso,
  referenceNowMs,
}: {
  application: JobApplicationListItem;
  todayIso: string;
  referenceNowMs: number;
}) {
  const workModeMeta = WORK_MODE_META[application.workMode];
  const appliedLabel = formatIsoCalendarDate(application.appliedDate);
  const warning = getApplicationWarning(application, todayIso, referenceNowMs);
  const scoreMeta =
    application.matchScore !== null
      ? getMatchScoreMeta(application.matchScore)
      : null;

  return (
    <>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Badge
          variant="outline"
          className={cn("px-1.5 py-0 text-[11px]", workModeMeta.badgeClass)}
        >
          {workModeMeta.label}
        </Badge>
        {scoreMeta ? (
          <Badge
            variant="outline"
            data-testid={`card-match-score-${application.id}`}
            className={cn("px-1.5 py-0 text-[11px] tabular-nums", scoreMeta.badgeClass)}
          >
            {scoreMeta.compactLabel} fit
          </Badge>
        ) : null}
        {application.hasReferral ? (
          <Badge
            variant="outline"
            data-testid={`card-referral-badge-${application.id}`}
            className="border-purple-200 bg-purple-50 px-1.5 py-0 text-[11px] text-purple-700 dark:border-purple-900 dark:bg-purple-950/50 dark:text-purple-300"
          >
            <UserCheck className="size-3" />
            Referral
          </Badge>
        ) : null}
        {application.location ? (
          <span className="inline-flex max-w-full items-center gap-1 truncate text-[11px] text-muted-foreground">
            <MapPin className="size-3 shrink-0" />
            <span className="truncate">{application.location}</span>
          </span>
        ) : null}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
        <PriorityStars rating={application.priorityRating} />
        {appliedLabel ? (
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
            <Calendar className="size-3" />
            <span>{appliedLabel}</span>
          </span>
        ) : null}
      </div>

      {warning ? (
        <div className="mt-2">
          <Badge variant="warning" className="w-full justify-start py-0.5 text-[11px]">
            <AlertTriangle className="size-3 shrink-0" />
            <span>{warning.label}</span>
          </Badge>
        </div>
      ) : null}
    </>
  );
}

export function ApplicationCardOverlay({
  application,
  todayIso,
  referenceNowMs,
}: ApplicationCardVisualProps) {
  return (
    <div className="w-[272px] rotate-1 cursor-grabbing rounded-lg border border-primary/40 bg-card p-3 shadow-lg ring-2 ring-primary/20">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">
            {application.companyName}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
            {application.roleTitle}
          </p>
        </div>
        <span className="shrink-0 p-1 text-muted-foreground/70">
          <GripVertical className="size-4" />
        </span>
      </div>
      <CardBodyDetails
        application={application}
        todayIso={todayIso}
        referenceNowMs={referenceNowMs}
      />
    </div>
  );
}

interface ApplicationCardProps {
  application: JobApplicationListItem;
  todayIso: string;
  referenceNowMs: number;
  isSelected: boolean;
  onSelect: (applicationId: string) => void;
}

export function ApplicationCard({
  application,
  todayIso,
  referenceNowMs,
  isSelected,
  onSelect,
}: ApplicationCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: application.id,
    data: {
      type: "card",
      status: application.status,
      application,
    },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const pointerDownHandler = listeners?.onPointerDown as
    | React.PointerEventHandler<HTMLDivElement>
    | undefined;
  const keyDownHandler = listeners?.onKeyDown as
    | React.KeyboardEventHandler<HTMLButtonElement>
    | undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`application-card-${application.id}`}
      data-application-id={application.id}
      onPointerDown={pointerDownHandler}
      onClick={() => onSelect(application.id)}
      className={cn(
        "group cursor-pointer rounded-lg border bg-card p-3 shadow-2xs transition-all hover:border-foreground/25 hover:shadow-xs",
        isSelected && "border-primary/60 ring-2 ring-primary/35",
        isDragging && "opacity-35 shadow-none",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(application.id);
          }}
          className="min-w-0 flex-1 text-left focus:outline-none focus-visible:underline"
        >
          <p className="truncate text-sm font-semibold text-foreground">
            {application.companyName}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
            {application.roleTitle}
          </p>
        </button>

        <button
          type="button"
          {...attributes}
          onKeyDown={keyDownHandler}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Drag ${application.companyName} ${application.roleTitle}`}
          data-testid={`drag-handle-${application.id}`}
          className="shrink-0 cursor-grab rounded p-1 text-muted-foreground/50 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
      </div>

      <CardBodyDetails
        application={application}
        todayIso={todayIso}
        referenceNowMs={referenceNowMs}
      />
    </div>
  );
}
