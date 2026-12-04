"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  APPLICATION_STATUSES,
  WORK_MODES,
  type ApplicationStatus,
  type JobApplication,
  type OutreachTemplateRecord,
  type WorkMode,
} from "@/db/schema";
import type { OutreachVariables } from "@/lib/templates/render-outreach";
import type {
  ActionableFollowUpItem,
  ApplicationDetail,
  JobApplicationListItem,
} from "@/server/services/application.service";
import type { ContactWithApplications } from "@/server/services/contact.service";
import type { DocumentWithUsage } from "@/server/services/document.service";
import type { ApplicationTailoringState } from "@/server/services/matching.service";
import type { DashboardMetrics } from "@/server/services/metrics.service";
import {
  filterApplications,
  getVisibleKanbanStatuses,
  sortApplicationsForTable,
  type SortDirection,
  type TableSortKey,
  type WorkspaceFilters,
  type WorkspaceViewMode,
} from "@/lib/workspace/constants";
import {
  reorderApplicationsAction,
  updateApplicationStatusAction,
  logFollowUpAction,
  markGhostedAction,
} from "@/app/(workspace)/actions";
import { FollowUpQueue } from "@/components/workspace/follow-up-queue";
import { KpiBar } from "@/components/workspace/kpi-bar";
import { WorkspaceToolbar } from "@/components/workspace/workspace-toolbar";
import {
  KanbanBoard,
  type KanbanCommitPayload,
} from "@/components/workspace/kanban-board";
import { ApplicationsTable } from "@/components/workspace/applications-table";
import { CreateApplicationDialog } from "@/components/workspace/create-application-dialog";
import { ApplicationDrawer } from "@/components/workspace/application-drawer";

const VALID_STATUSES = new Set<string>(APPLICATION_STATUSES);
const VALID_WORK_MODES = new Set<string>(WORK_MODES);
const VALID_SORT_KEYS = new Set<TableSortKey>([
  "companyName",
  "roleTitle",
  "status",
  "matchScore",
  "priorityRating",
  "appliedDate",
  "nextFollowUpDate",
  "updatedAt",
]);

function parseFiltersFromSearchParams(
  searchParams: URLSearchParams,
): WorkspaceFilters {
  const rawQ = searchParams.get("q") ?? "";
  const rawStatus = searchParams.get("status");
  const status: ApplicationStatus | "ALL" =
    rawStatus && VALID_STATUSES.has(rawStatus)
      ? (rawStatus as ApplicationStatus)
      : "ALL";

  const rawWorkMode = searchParams.get("workMode");
  const workMode: WorkMode | "ALL" =
    rawWorkMode && VALID_WORK_MODES.has(rawWorkMode)
      ? (rawWorkMode as WorkMode)
      : "ALL";

  const rawPriority = searchParams.get("minPriority");
  const parsedPriority = rawPriority ? Number(rawPriority) : Number.NaN;
  const minPriority =
    Number.isInteger(parsedPriority) &&
    parsedPriority >= 1 &&
    parsedPriority <= 5
      ? parsedPriority
      : null;

  const showClosed = searchParams.get("showClosed") === "true";
  const view: WorkspaceViewMode =
    searchParams.get("view") === "table" ? "table" : "kanban";

  const rawSortBy = searchParams.get("sortBy");
  const sortBy: TableSortKey =
    rawSortBy && VALID_SORT_KEYS.has(rawSortBy as TableSortKey)
      ? (rawSortBy as TableSortKey)
      : "updatedAt";

  const sortOrder: SortDirection =
    searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

  const appId = searchParams.get("appId");

  return {
    q: rawQ,
    status,
    workMode,
    minPriority,
    showClosed,
    view,
    sortBy,
    sortOrder,
    appId,
  };
}

interface WorkspaceShellProps {
  initialApplications: JobApplicationListItem[];
  metrics: DashboardMetrics;
  actionableFollowUps: ActionableFollowUpItem[];
  todayIso: string;
  referenceNowMs: number;
  resolvedAppId: string | null;
  selectedApplication: ApplicationDetail | null;
  selectedApplicationFit: ApplicationTailoringState | null;
  userDocuments: DocumentWithUsage[];
  userContacts: ContactWithApplications[];
  outreachTemplates: OutreachTemplateRecord[];
  outreachUserContext: Pick<
    OutreachVariables,
    "myName" | "myHeadline" | "linkedinUrl"
  >;
}

export function WorkspaceShell({
  initialApplications,
  metrics,
  actionableFollowUps,
  todayIso,
  referenceNowMs,
  resolvedAppId,
  selectedApplication,
  selectedApplicationFit,
  userDocuments,
  userContacts,
  outreachTemplates,
  outreachUserContext,
}: WorkspaceShellProps) {
  const [followUpQueueOpen, setFollowUpQueueOpen] = useState(
    actionableFollowUps.length > 0,
  );
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const filters = useMemo(
    () => parseFiltersFromSearchParams(searchParams),
    [searchParams],
  );

  // Optimistic applications state synced cleanly from RSC props when idle
  const [applications, setApplications] =
    useState<JobApplicationListItem[]>(initialApplications);
  const [syncedSource, setSyncedSource] =
    useState<JobApplicationListItem[]>(initialApplications);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [pendingMutationCount, setPendingMutationCount] = useState(0);

  if (
    initialApplications !== syncedSource &&
    activeDragId === null &&
    pendingMutationCount === 0
  ) {
    setSyncedSource(initialApplications);
    setApplications(initialApplications);
  }

  // Local search input state for 0ms responsive typing with debounced URL sync
  const [searchInput, setSearchInput] = useState(filters.q);
  const [syncedQueryParam, setSyncedQueryParam] = useState(filters.q);
  if (filters.q !== syncedQueryParam) {
    setSyncedQueryParam(filters.q);
    setSearchInput(filters.q);
  }

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createDefaultStatus, setCreateDefaultStatus] =
    useState<ApplicationStatus>("SAVED");

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateUrlParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchParams.toString());
      mutate(next);
      const queryString = next.toString();
      router.replace(queryString ? `${pathname}?${queryString}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  const handleSearchInputChange = useCallback(
    (value: string) => {
      setSearchInput(value);
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
      searchDebounceRef.current = setTimeout(() => {
        updateUrlParams((params) => {
          const trimmed = value.trim();
          if (trimmed) {
            params.set("q", value);
          } else {
            params.delete("q");
          }
        });
      }, 200);
    },
    [updateUrlParams],
  );

  const handleStatusChange = useCallback(
    (value: ApplicationStatus | "ALL") => {
      updateUrlParams((params) => {
        if (value === "ALL") {
          params.delete("status");
        } else {
          params.set("status", value);
        }
      });
    },
    [updateUrlParams],
  );

  const handleWorkModeChange = useCallback(
    (value: WorkMode | "ALL") => {
      updateUrlParams((params) => {
        if (value === "ALL") {
          params.delete("workMode");
        } else {
          params.set("workMode", value);
        }
      });
    },
    [updateUrlParams],
  );

  const handleMinPriorityChange = useCallback(
    (value: number | null) => {
      updateUrlParams((params) => {
        if (value === null) {
          params.delete("minPriority");
        } else {
          params.set("minPriority", String(value));
        }
      });
    },
    [updateUrlParams],
  );

  const handleShowClosedChange = useCallback(
    (checked: boolean) => {
      updateUrlParams((params) => {
        if (checked) {
          params.set("showClosed", "true");
        } else {
          params.delete("showClosed");
        }
      });
    },
    [updateUrlParams],
  );

  const handleViewChange = useCallback(
    (view: WorkspaceViewMode) => {
      updateUrlParams((params) => {
        if (view === "kanban") {
          params.delete("view");
        } else {
          params.set("view", "table");
        }
      });
    },
    [updateUrlParams],
  );

  const handleClearFilters = useCallback(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    setSearchInput("");
    updateUrlParams((params) => {
      params.delete("q");
      params.delete("status");
      params.delete("workMode");
      params.delete("minPriority");
    });
  }, [updateUrlParams]);

  const handleSortChange = useCallback(
    (column: TableSortKey) => {
      updateUrlParams((params) => {
        if (filters.sortBy === column) {
          const nextOrder: SortDirection =
            filters.sortOrder === "asc" ? "desc" : "asc";
          params.set("sortBy", column);
          params.set("sortOrder", nextOrder);
        } else {
          const defaultOrder: SortDirection =
            column === "updatedAt" ||
            column === "appliedDate" ||
            column === "priorityRating" ||
            column === "matchScore"
              ? "desc"
              : "asc";
          params.set("sortBy", column);
          params.set("sortOrder", defaultOrder);
        }
      });
    },
    [filters.sortBy, filters.sortOrder, updateUrlParams],
  );

  const handleSelectApplication = useCallback(
    (applicationId: string) => {
      updateUrlParams((params) => {
        params.set("appId", applicationId);
      });
    },
    [updateUrlParams],
  );

  const handleCloseDrawer = useCallback(() => {
    updateUrlParams((params) => {
      params.delete("appId");
    });
  }, [updateUrlParams]);

  const handleOpenCreateModal = useCallback((status: ApplicationStatus) => {
    setCreateDefaultStatus(status);
    setCreateDialogOpen(true);
  }, []);

  const handleCreated = useCallback((created: JobApplication) => {
    setApplications((prev) => [
      ...prev,
      { ...created, matchScore: null, hasReferral: false, contactCount: 0 },
    ]);
  }, []);

  const handleApplicationUpdated = useCallback((updated: JobApplication) => {
    setApplications((prev) =>
      prev.map((item) =>
        item.id === updated.id
          ? {
              ...updated,
              matchScore: item.matchScore,
              hasReferral: item.hasReferral,
              contactCount: item.contactCount,
            }
          : item,
      ),
    );
  }, []);

  const handleMatchScoreUpdated = useCallback(
    (applicationId: string, matchScore: number) => {
      setApplications((prev) =>
        prev.map((item) =>
          item.id === applicationId ? { ...item, matchScore } : item,
        ),
      );
    },
    [],
  );

  const handleContactsUpdated = useCallback(
    (applicationId: string, hasReferral: boolean, contactCount: number) => {
      setApplications((prev) =>
        prev.map((item) =>
          item.id === applicationId
            ? { ...item, hasReferral, contactCount }
            : item,
        ),
      );
    },
    [],
  );

  const handleApplicationDeleted = useCallback((applicationId: string) => {
    setApplications((prev) => prev.filter((item) => item.id !== applicationId));
  }, []);

  const fallbackSelectedApplication = useMemo(() => {
    if (!filters.appId) return null;
    return applications.find((item) => item.id === filters.appId) ?? null;
  }, [applications, filters.appId]);

  const handleCommitDrag = useCallback(
    async (payload: KanbanCommitPayload) => {
      setApplications(payload.nextApplications);
      setPendingMutationCount((c) => c + 1);

      try {
        const result =
          payload.kind === "move"
            ? await updateApplicationStatusAction({
                applicationId: payload.applicationId,
                targetStatus: payload.targetStatus,
                targetOrder: payload.targetOrder,
              })
            : await reorderApplicationsAction({
                movedId: payload.applicationId,
                items: payload.columnItems,
              });

        if (!result.success) {
          setApplications(payload.previousApplications);
          toast.error(result.error);
          return;
        }

        if (payload.movedFromSavedToApplied) {
          toast.success("Moved to Applied — applied date logged");
        }
      } catch {
        setApplications(payload.previousApplications);
        toast.error("Failed to save board order. Reverted changes.");
      } finally {
        setPendingMutationCount((c) => Math.max(0, c - 1));
      }
    },
    [],
  );

  const effectiveFilters = useMemo(
    () => ({
      q: searchInput,
      status: filters.status,
      workMode: filters.workMode,
      minPriority: filters.minPriority,
      showClosed: filters.showClosed,
    }),
    [
      filters.minPriority,
      filters.showClosed,
      filters.status,
      filters.workMode,
      searchInput,
    ],
  );

  const filteredApplications = useMemo(
    () => filterApplications(applications, effectiveFilters),
    [applications, effectiveFilters],
  );

  const sortedTableApplications = useMemo(
    () =>
      sortApplicationsForTable(
        filteredApplications,
        filters.sortBy,
        filters.sortOrder,
      ),
    [filteredApplications, filters.sortBy, filters.sortOrder],
  );

  const visibleKanbanStatuses = useMemo(
    () => getVisibleKanbanStatuses(filters.showClosed, filters.status),
    [filters.showClosed, filters.status],
  );

  const hasActiveFilters =
    searchInput.trim().length > 0 ||
    filters.status !== "ALL" ||
    filters.workMode !== "ALL" ||
    filters.minPriority !== null;

  const visibleFollowUps = useMemo(() => {
    const appMap = new Map(applications.map((app) => [app.id, app]));
    return actionableFollowUps.filter((item) => {
      const current = appMap.get(item.application.id) ?? item.application;
      if (
        current.status === "SAVED" ||
        current.status === "OFFER" ||
        current.status === "REJECTED" ||
        current.status === "GHOSTED"
      ) {
        return false;
      }
      if (current.nextFollowUpDate !== null && current.nextFollowUpDate > todayIso) {
        return false;
      }
      return true;
    });
  }, [actionableFollowUps, applications, todayIso]);

  const staleFollowUpsCount = useMemo(
    () => visibleFollowUps.filter((item) => item.reason === "STALE").length,
    [visibleFollowUps],
  );

  const handleLogFollowUp = useCallback(
    async (applicationId: string, note?: string | null) => {
      const result = await logFollowUpAction(applicationId, note);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setApplications((prev) =>
        prev.map((app) =>
          app.id === result.data.application.id
            ? {
                ...result.data.application,
                matchScore: app.matchScore,
                hasReferral: app.hasReferral,
                contactCount: app.contactCount,
              }
            : app,
        ),
      );
      toast.success(
        `Follow-up logged for ${result.data.application.companyName}. Next reminder set to ${result.data.application.nextFollowUpDate}.`,
      );
      router.refresh();
    },
    [router],
  );

  const handleMarkGhosted = useCallback(
    async (applicationId: string) => {
      const result = await markGhostedAction(applicationId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setApplications((prev) =>
        prev.map((app) =>
          app.id === result.data.application.id
            ? {
                ...result.data.application,
                matchScore: app.matchScore,
                hasReferral: app.hasReferral,
                contactCount: app.contactCount,
              }
            : app,
        ),
      );
      toast.success(
        `Marked ${result.data.application.companyName} as Ghosted.`,
      );
      router.refresh();
    },
    [router],
  );

  return (
    <div className="space-y-5">
      <KpiBar
        metrics={metrics}
        staleCount={staleFollowUpsCount}
        isFollowUpQueueOpen={followUpQueueOpen}
        onFollowUpClick={() => {
          setFollowUpQueueOpen((prev) => !prev);
        }}
      />
      <FollowUpQueue
        items={visibleFollowUps}
        isOpen={followUpQueueOpen}
        onToggleOpen={() => setFollowUpQueueOpen((prev) => !prev)}
        onOpenApplication={handleSelectApplication}
        onLogFollowUp={handleLogFollowUp}
        onMarkGhosted={handleMarkGhosted}
      />

      <WorkspaceToolbar
        searchInput={searchInput}
        onSearchInputChange={handleSearchInputChange}
        filters={filters}
        onStatusChange={handleStatusChange}
        onWorkModeChange={handleWorkModeChange}
        onMinPriorityChange={handleMinPriorityChange}
        onShowClosedChange={handleShowClosedChange}
        onViewChange={handleViewChange}
        onClearFilters={handleClearFilters}
        onAddApplicationClick={() => handleOpenCreateModal("SAVED")}
        totalFilteredCount={filteredApplications.length}
        totalCount={applications.length}
      />

      {filters.view === "table" ? (
        <ApplicationsTable
          applications={sortedTableApplications}
          sortBy={filters.sortBy}
          sortOrder={filters.sortOrder}
          selectedAppId={filters.appId}
          todayIso={todayIso}
          referenceNowMs={referenceNowMs}
          hasActiveFilters={hasActiveFilters}
          onSortChange={handleSortChange}
          onSelectApplication={handleSelectApplication}
          onClearFilters={handleClearFilters}
          onAddApplicationClick={() => handleOpenCreateModal("SAVED")}
        />
      ) : (
        <KanbanBoard
          allApplications={applications}
          visibleApplications={filteredApplications}
          visibleStatuses={visibleKanbanStatuses}
          selectedAppId={filters.appId}
          todayIso={todayIso}
          referenceNowMs={referenceNowMs}
          onSelectApplication={handleSelectApplication}
          onQuickAdd={handleOpenCreateModal}
          onPreviewApplications={setApplications}
          onActiveDragChange={setActiveDragId}
          onCommitDrag={handleCommitDrag}
        />
      )}

      <CreateApplicationDialog
        open={createDialogOpen}
        defaultStatus={createDefaultStatus}
        onOpenChange={setCreateDialogOpen}
        onCreated={handleCreated}
      />

      <ApplicationDrawer
        selectedAppId={filters.appId}
        resolvedAppId={resolvedAppId}
        applicationDetail={selectedApplication}
        applicationFit={selectedApplicationFit}
        fallbackApplication={fallbackSelectedApplication}
        allDocuments={userDocuments}
        allContacts={userContacts}
        outreachTemplates={outreachTemplates}
        outreachUserContext={outreachUserContext}
        todayIso={todayIso}
        onClose={handleCloseDrawer}
        onApplicationUpdated={handleApplicationUpdated}
        onMatchScoreUpdated={handleMatchScoreUpdated}
        onContactsUpdated={handleContactsUpdated}
        onApplicationDeleted={handleApplicationDeleted}
      />
    </div>
  );
}
