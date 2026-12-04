"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Plus } from "lucide-react";
import type { ApplicationStatus } from "@/db/schema";
import type { JobApplicationListItem } from "@/server/services/application.service";
import { STATUS_META } from "@/lib/workspace/constants";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ApplicationCard,
  ApplicationCardOverlay,
} from "@/components/workspace/application-card";

const COLUMN_ID_PREFIX = "column:";

function toColumnDroppableId(status: ApplicationStatus): string {
  return `${COLUMN_ID_PREFIX}${status}`;
}

function parseColumnDroppableId(id: string): ApplicationStatus | null {
  if (!id.startsWith(COLUMN_ID_PREFIX)) return null;
  return id.slice(COLUMN_ID_PREFIX.length) as ApplicationStatus;
}

const kanbanCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    return pointerCollisions;
  }
  return closestCorners(args);
};

interface KanbanColumnProps {
  status: ApplicationStatus;
  applications: JobApplicationListItem[];
  selectedAppId: string | null;
  todayIso: string;
  referenceNowMs: number;
  onSelectApplication: (applicationId: string) => void;
  onQuickAdd: (status: ApplicationStatus) => void;
}

function KanbanColumn({
  status,
  applications,
  selectedAppId,
  todayIso,
  referenceNowMs,
  onSelectApplication,
  onQuickAdd,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: toColumnDroppableId(status),
    data: {
      type: "column",
      status,
    },
  });

  const meta = STATUS_META[status];
  const itemIds = useMemo(
    () => applications.map((app) => app.id),
    [applications],
  );

  return (
    <section
      aria-label={`${meta.label} column`}
      data-testid={`kanban-column-${status}`}
      className="flex w-[290px] shrink-0 flex-col rounded-xl border bg-muted/40"
    >
      <header className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("size-2 shrink-0 rounded-full", meta.dotClass)} />
          <h2 className="truncate text-xs font-semibold tracking-wide text-foreground uppercase">
            {meta.label}
          </h2>
          <Badge
            variant="secondary"
            data-testid={`column-count-${status}`}
            className="h-5 min-w-5 justify-center px-1.5 text-[11px] tabular-nums"
          >
            {applications.length}
          </Badge>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Add application in ${meta.label}`}
          data-testid={`column-add-${status}`}
          onClick={() => onQuickAdd(status)}
          className="size-6 rounded-md text-muted-foreground hover:text-foreground"
        >
          <Plus className="size-3.5" />
        </Button>
      </header>

      <SortableContext
        id={status}
        items={itemIds}
        strategy={verticalListSortingStrategy}
      >
        <div
          ref={setNodeRef}
          className={cn(
            "flex min-h-[260px] flex-1 flex-col gap-2.5 p-2.5 transition-colors",
            isOver && "rounded-b-xl bg-primary/5 ring-1 ring-primary/30 ring-inset",
          )}
        >
          {applications.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/70 p-4 text-center text-xs text-muted-foreground">
              Drop card here or click +
            </div>
          ) : (
            applications.map((app) => (
              <ApplicationCard
                key={app.id}
                application={app}
                todayIso={todayIso}
                referenceNowMs={referenceNowMs}
                isSelected={selectedAppId === app.id}
                onSelect={onSelectApplication}
              />
            ))
          )}
        </div>
      </SortableContext>
    </section>
  );
}

export interface KanbanCommitPayload {
  kind: "move" | "reorder";
  applicationId: string;
  targetStatus: ApplicationStatus;
  targetOrder: number;
  columnItems: Array<{
    id: string;
    status: ApplicationStatus;
    boardOrder: number;
  }>;
  nextApplications: JobApplicationListItem[];
  previousApplications: JobApplicationListItem[];
  movedFromSavedToApplied: boolean;
}

interface KanbanBoardProps {
  allApplications: JobApplicationListItem[];
  visibleApplications: JobApplicationListItem[];
  visibleStatuses: ApplicationStatus[];
  selectedAppId: string | null;
  todayIso: string;
  referenceNowMs: number;
  onSelectApplication: (applicationId: string) => void;
  onQuickAdd: (status: ApplicationStatus) => void;
  onPreviewApplications: (nextApplications: JobApplicationListItem[]) => void;
  onActiveDragChange: (activeId: string | null) => void;
  onCommitDrag: (payload: KanbanCommitPayload) => void;
}

function getSortedColumnApps(
  apps: JobApplicationListItem[],
  status: ApplicationStatus,
): JobApplicationListItem[] {
  return apps
    .filter((app) => app.status === status)
    .sort((a, b) => a.boardOrder - b.boardOrder);
}

function resequenceStatusColumns(
  apps: JobApplicationListItem[],
  statusesToResequence: Set<ApplicationStatus>,
): JobApplicationListItem[] {
  const orderLookup = new Map<string, number>();

  for (const status of statusesToResequence) {
    const colApps = getSortedColumnApps(apps, status);
    colApps.forEach((item, idx) => {
      orderLookup.set(item.id, idx);
    });
  }

  return apps.map((app) => {
    const nextOrder = orderLookup.get(app.id);
    if (nextOrder === undefined || nextOrder === app.boardOrder) {
      return app;
    }
    return { ...app, boardOrder: nextOrder };
  });
}

export function KanbanBoard({
  allApplications,
  visibleApplications,
  visibleStatuses,
  selectedAppId,
  todayIso,
  referenceNowMs,
  onSelectApplication,
  onQuickAdd,
  onPreviewApplications,
  onActiveDragChange,
  onCommitDrag,
}: KanbanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const dragSnapshotRef = useRef<JobApplicationListItem[] | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const visibleByStatus = useMemo(() => {
    const grouped = new Map<ApplicationStatus, JobApplicationListItem[]>();
    for (const status of visibleStatuses) {
      grouped.set(status, []);
    }
    for (const app of visibleApplications) {
      const bucket = grouped.get(app.status);
      if (bucket) {
        bucket.push(app);
      }
    }
    for (const [, bucket] of grouped) {
      bucket.sort((a, b) => a.boardOrder - b.boardOrder);
    }
    return grouped;
  }, [visibleApplications, visibleStatuses]);

  const activeApplication = useMemo(
    () =>
      activeId
        ? allApplications.find((app) => app.id === activeId) ?? null
        : null,
    [activeId, allApplications],
  );

  const resolveTargetFromOver = useCallback(
    (
      overId: string,
      currentApps: JobApplicationListItem[],
    ): { status: ApplicationStatus; overCardId: string | null } | null => {
      const colStatus = parseColumnDroppableId(overId);
      if (colStatus) {
        return { status: colStatus, overCardId: null };
      }
      const overCard = currentApps.find((app) => app.id === overId);
      if (!overCard) return null;
      return { status: overCard.status, overCardId: overCard.id };
    },
    [],
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const id = String(event.active.id);
      dragSnapshotRef.current = allApplications;
      setActiveId(id);
      onActiveDragChange(id);
    },
    [allApplications, onActiveDragChange],
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const { active, over } = event;
      if (!over) return;

      const draggedId = String(active.id);
      const overId = String(over.id);
      if (draggedId === overId) return;

      const draggedApp = allApplications.find((app) => app.id === draggedId);
      if (!draggedApp) return;

      const target = resolveTargetFromOver(overId, allApplications);
      if (!target || target.status === draggedApp.status) {
        return;
      }

      const sourceStatus = draggedApp.status;
      const targetStatus = target.status;

      const sourceApps = getSortedColumnApps(allApplications, sourceStatus).filter(
        (app) => app.id !== draggedId,
      );
      const destApps = getSortedColumnApps(allApplications, targetStatus);

      let insertIndex = destApps.length;
      if (target.overCardId) {
        const overIdx = destApps.findIndex((app) => app.id === target.overCardId);
        if (overIdx !== -1) {
          const isBelowOverItem =
            over &&
            active.rect.current.translated &&
            active.rect.current.translated.top >
              over.rect.top + over.rect.height;
          insertIndex = isBelowOverItem ? overIdx + 1 : overIdx;
        }
      }

      const movedApp: JobApplicationListItem = {
        ...draggedApp,
        status: targetStatus,
      };
      const updatedDest = [...destApps];
      updatedDest.splice(insertIndex, 0, movedApp);

      const orderMap = new Map<string, { status: ApplicationStatus; boardOrder: number }>();
      sourceApps.forEach((app, idx) => {
        orderMap.set(app.id, { status: sourceStatus, boardOrder: idx });
      });
      updatedDest.forEach((app, idx) => {
        orderMap.set(app.id, { status: targetStatus, boardOrder: idx });
      });

      const nextApps = allApplications.map((app) => {
        const next = orderMap.get(app.id);
        return next
          ? { ...app, status: next.status, boardOrder: next.boardOrder }
          : app;
      });

      onPreviewApplications(nextApps);
    },
    [allApplications, onPreviewApplications, resolveTargetFromOver],
  );

  const handleDragCancel = useCallback(() => {
    const snapshot = dragSnapshotRef.current;
      dragSnapshotRef.current = null;
      setActiveId(null);
      onActiveDragChange(null);
    if (snapshot) {
      onPreviewApplications(snapshot);
    }
  }, [onActiveDragChange, onPreviewApplications]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      const snapshot = dragSnapshotRef.current ?? allApplications;
      dragSnapshotRef.current = null;
      setActiveId(null);
      onActiveDragChange(null);

      if (!over) {
        onPreviewApplications(snapshot);
        return;
      }

      const draggedId = String(active.id);
      const overId = String(over.id);

      const originalApp = snapshot.find((app) => app.id === draggedId);
      const currentApp = allApplications.find((app) => app.id === draggedId);
      if (!originalApp || !currentApp) {
        onPreviewApplications(snapshot);
        return;
      }

      const target = resolveTargetFromOver(overId, allApplications);
      if (!target) {
        onPreviewApplications(snapshot);
        return;
      }

      const targetStatus = target.status;
      let workingApps = allApplications;

      // Ensure final column sequence reflects intra-column reordering when dropped on another card
      const currentColApps = getSortedColumnApps(workingApps, targetStatus);
      const currentIdx = currentColApps.findIndex((app) => app.id === draggedId);

      if (target.overCardId && target.overCardId !== draggedId) {
        const overIdx = currentColApps.findIndex(
          (app) => app.id === target.overCardId,
        );
        if (currentIdx !== -1 && overIdx !== -1 && currentIdx !== overIdx) {
          const reorderedCol = arrayMove(currentColApps, currentIdx, overIdx);
          const orderById = new Map(
            reorderedCol.map((item, idx) => [item.id, idx]),
          );
          workingApps = workingApps.map((app) => {
            const newOrder = orderById.get(app.id);
            return newOrder !== undefined ? { ...app, boardOrder: newOrder } : app;
          });
        }
      }

      const affectedStatuses = new Set<ApplicationStatus>([
        originalApp.status,
        targetStatus,
      ]);
      workingApps = resequenceStatusColumns(workingApps, affectedStatuses);

      const finalColApps = getSortedColumnApps(workingApps, targetStatus);
      const finalOrder = finalColApps.findIndex((app) => app.id === draggedId);

      if (finalOrder === -1) {
        onPreviewApplications(snapshot);
        return;
      }

      const originalColApps = getSortedColumnApps(snapshot, originalApp.status);
      const originalIndex = originalColApps.findIndex(
        (app) => app.id === draggedId,
      );

      if (
        originalApp.status === targetStatus &&
        originalIndex === finalOrder
      ) {
        onPreviewApplications(snapshot);
        return;
      }

      const movedFromSavedToApplied =
        originalApp.status === "SAVED" && targetStatus === "APPLIED";

      if (movedFromSavedToApplied && !originalApp.appliedDate) {
        workingApps = workingApps.map((app) =>
          app.id === draggedId ? { ...app, appliedDate: todayIso } : app,
        );
      }

      onCommitDrag({
        kind: originalApp.status === targetStatus ? "reorder" : "move",
        applicationId: draggedId,
        targetStatus,
        targetOrder: finalOrder,
        columnItems: finalColApps.map((item, idx) => ({
          id: item.id,
          status: targetStatus,
          boardOrder: idx,
        })),
        nextApplications: workingApps,
        previousApplications: snapshot,
        movedFromSavedToApplied,
      });
    },
    [
      allApplications,
      onActiveDragChange,
      onCommitDrag,
      onPreviewApplications,
      resolveTargetFromOver,
      todayIso,
    ],
  );

  return (
    <DndContext
      id="jobhunter-kanban-board"
      sensors={sensors}
      collisionDetection={kanbanCollisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="flex items-start gap-4 overflow-x-auto pb-4">
        {visibleStatuses.map((status) => (
          <KanbanColumn
            key={status}
            status={status}
            applications={visibleByStatus.get(status) ?? []}
            selectedAppId={selectedAppId}
            todayIso={todayIso}
            referenceNowMs={referenceNowMs}
            onSelectApplication={onSelectApplication}
            onQuickAdd={onQuickAdd}
          />
        ))}
      </div>

      <DragOverlay>
        {activeApplication ? (
          <ApplicationCardOverlay
            application={activeApplication}
            todayIso={todayIso}
            referenceNowMs={referenceNowMs}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
