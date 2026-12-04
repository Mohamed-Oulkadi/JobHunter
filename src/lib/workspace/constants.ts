import type {
  ApplicationEventType,
  ApplicationStatus,
  DocumentType,
  JobApplication,
  WorkMode,
} from "@/db/schema";

export const ACTIVE_PIPELINE_STATUSES: readonly ApplicationStatus[] = [
  "SAVED",
  "APPLIED",
  "SCREENING",
  "TECHNICAL_INTERVIEW",
  "FINAL_ROUND",
  "OFFER",
] as const;

export const CLOSED_PIPELINE_STATUSES: readonly ApplicationStatus[] = [
  "REJECTED",
  "GHOSTED",
] as const;

export const ALL_PIPELINE_STATUSES: readonly ApplicationStatus[] = [
  ...ACTIVE_PIPELINE_STATUSES,
  ...CLOSED_PIPELINE_STATUSES,
] as const;

export const FOLLOW_UP_CLOSED_STATUSES = new Set<ApplicationStatus>([
  "REJECTED",
  "GHOSTED",
  "OFFER",
]);

export interface StatusMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  orderRank: number;
}

export const STATUS_META: Record<ApplicationStatus, StatusMeta> = {
  SAVED: {
    label: "Saved",
    badgeClass:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
    dotClass: "bg-slate-400",
    orderRank: 0,
  },
  APPLIED: {
    label: "Applied",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300",
    dotClass: "bg-blue-500",
    orderRank: 1,
  },
  SCREENING: {
    label: "Screening",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-300",
    dotClass: "bg-violet-500",
    orderRank: 2,
  },
  TECHNICAL_INTERVIEW: {
    label: "Technical Interview",
    badgeClass:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300",
    dotClass: "bg-indigo-500",
    orderRank: 3,
  },
  FINAL_ROUND: {
    label: "Final Round",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
    dotClass: "bg-amber-500",
    orderRank: 4,
  },
  OFFER: {
    label: "Offer",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
    orderRank: 5,
  },
  REJECTED: {
    label: "Rejected",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300",
    dotClass: "bg-rose-500",
    orderRank: 6,
  },
  GHOSTED: {
    label: "Ghosted",
    badgeClass:
      "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400",
    dotClass: "bg-zinc-400",
    orderRank: 7,
  },
};

export const WORK_MODE_META: Record<
  WorkMode,
  { label: string; badgeClass: string }
> = {
  REMOTE: {
    label: "Remote",
    badgeClass:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/50 dark:text-teal-300",
  },
  HYBRID: {
    label: "Hybrid",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300",
  },
  ONSITE: {
    label: "Onsite",
    badgeClass:
      "border-stone-200 bg-stone-100 text-stone-700 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300",
  },
};

export type WorkspaceViewMode = "kanban" | "table";

export type TableSortKey =
  | "companyName"
  | "roleTitle"
  | "status"
  | "matchScore"
  | "priorityRating"
  | "appliedDate"
  | "nextFollowUpDate"
  | "updatedAt";

export function getMatchScoreMeta(score: number): {
  label: string;
  compactLabel: string;
  badgeClass: string;
  barClass: string;
} {
  if (score >= 75) {
    return {
      label: `${score}% Match`,
      compactLabel: `${score}%`,
      badgeClass:
        "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
      barClass: "bg-emerald-500",
    };
  }
  if (score >= 45) {
    return {
      label: `${score}% Match`,
      compactLabel: `${score}%`,
      badgeClass:
        "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
      barClass: "bg-amber-500",
    };
  }
  return {
    label: `${score}% Match`,
    compactLabel: `${score}%`,
    badgeClass:
      "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
    barClass: "bg-rose-500",
  };
}

export type SortDirection = "asc" | "desc";

export interface WorkspaceFilters {
  q: string;
  status: ApplicationStatus | "ALL";
  workMode: WorkMode | "ALL";
  minPriority: number | null;
  showClosed: boolean;
  view: WorkspaceViewMode;
  sortBy: TableSortKey;
  sortOrder: SortDirection;
  appId: string | null;
}

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Formats a YYYY-MM-DD calendar date in UTC to avoid local-timezone off-by-one shifts.
 */
export function formatIsoCalendarDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [year, month, day] = parts;
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDate);
}

export function formatShortTimestamp(value: Date | string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(toDate(value));
}

function formatCompactMoney(amount: number, currency: string): string {
  const upper = currency.toUpperCase();
  const symbolMap: Record<string, string> = {
    USD: "$",
    CAD: "CA$",
    AUD: "A$",
    EUR: "€",
    GBP: "£",
  };
  const prefix = symbolMap[upper] ?? `${upper} `;
  if (amount >= 1000) {
    const k = amount / 1000;
    const formatted = Number.isInteger(k) ? String(k) : k.toFixed(1);
    return `${prefix}${formatted}k`;
  }
  return `${prefix}${amount.toLocaleString("en-US")}`;
}

export function formatSalaryRange(
  salaryMin: number | null,
  salaryMax: number | null,
  currency: string,
): string | null {
  if (salaryMin == null && salaryMax == null) return null;
  if (salaryMin != null && salaryMax != null) {
    if (salaryMin === salaryMax) {
      return formatCompactMoney(salaryMin, currency);
    }
    return `${formatCompactMoney(salaryMin, currency)} – ${formatCompactMoney(salaryMax, currency)}`;
  }
  if (salaryMin != null) {
    return `${formatCompactMoney(salaryMin, currency)}+`;
  }
  return `Up to ${formatCompactMoney(salaryMax!, currency)}`;
}

export interface ApplicationWarning {
  label: string;
  reason: "overdue" | "due_today" | "stale_applied";
}

/**
 * Checks whether an application needs an amber warning badge:
 * - nextFollowUpDate is today or overdue (for non-closed statuses), OR
 * - status === "APPLIED" and updatedAt is older than 14 days.
 */
export function getApplicationWarning(
  app: JobApplication,
  todayIso: string,
  referenceNowMs: number,
): ApplicationWarning | null {
  if (
    app.nextFollowUpDate !== null &&
    !FOLLOW_UP_CLOSED_STATUSES.has(app.status)
  ) {
    if (app.nextFollowUpDate < todayIso) {
      return { label: "Follow-up overdue", reason: "overdue" };
    }
    if (app.nextFollowUpDate === todayIso) {
      return { label: "Follow-up due today", reason: "due_today" };
    }
  }

  if (app.status === "APPLIED") {
    const ageMs = referenceNowMs - toDate(app.updatedAt).getTime();
    if (ageMs > FOURTEEN_DAYS_MS) {
      return { label: "14d+ no update", reason: "stale_applied" };
    }
  }

  return null;
}

/**
 * Applies client-side toolbar filters consistently across Kanban and Table views.
 */
export function filterApplications<T extends JobApplication>(
  applications: T[],
  filters: Pick<
    WorkspaceFilters,
    "q" | "status" | "workMode" | "minPriority" | "showClosed"
  >,
): T[] {
  const query = filters.q.trim().toLowerCase();

  return applications.filter((app) => {
    const isClosed =
      app.status === "REJECTED" || app.status === "GHOSTED";

    if (filters.status !== "ALL") {
      if (app.status !== filters.status) return false;
    } else if (isClosed && !filters.showClosed) {
      return false;
    }

    if (filters.workMode !== "ALL" && app.workMode !== filters.workMode) {
      return false;
    }

    if (
      filters.minPriority !== null &&
      app.priorityRating < filters.minPriority
    ) {
      return false;
    }

    if (query.length > 0) {
      const companyMatch = app.companyName.toLowerCase().includes(query);
      const roleMatch = app.roleTitle.toLowerCase().includes(query);
      const locationMatch = (app.location ?? "").toLowerCase().includes(query);
      if (!companyMatch && !roleMatch && !locationMatch) {
        return false;
      }
    }

    return true;
  });
}

function compareNullableStrings(
  a: string | null,
  b: string | null,
  direction: SortDirection,
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const cmp = a.localeCompare(b, undefined, { sensitivity: "base" });
  return direction === "asc" ? cmp : -cmp;
}

/**
 * Sorts applications for Table View while keeping null dates last.
 */
export function sortApplicationsForTable<
  T extends JobApplication & { matchScore?: number | null },
>(
  applications: T[],
  sortBy: TableSortKey,
  sortOrder: SortDirection,
): T[] {
  const copy = [...applications];
  const factor = sortOrder === "asc" ? 1 : -1;

  copy.sort((a, b) => {
    let cmp = 0;
    switch (sortBy) {
      case "companyName":
        cmp = a.companyName.localeCompare(b.companyName, undefined, {
          sensitivity: "base",
        }) * factor;
        break;
      case "roleTitle":
        cmp = a.roleTitle.localeCompare(b.roleTitle, undefined, {
          sensitivity: "base",
        }) * factor;
        break;
      case "status":
        cmp =
          (STATUS_META[a.status].orderRank - STATUS_META[b.status].orderRank) *
          factor;
        break;
      case "matchScore": {
        const aScore = a.matchScore ?? null;
        const bScore = b.matchScore ?? null;
        if (aScore === null && bScore === null) break;
        if (aScore === null) return 1;
        if (bScore === null) return -1;
        cmp = (aScore - bScore) * factor;
        break;
      }
      case "priorityRating":
        cmp = (a.priorityRating - b.priorityRating) * factor;
        break;
      case "appliedDate":
        return compareNullableStrings(a.appliedDate, b.appliedDate, sortOrder);
      case "nextFollowUpDate":
        return compareNullableStrings(
          a.nextFollowUpDate,
          b.nextFollowUpDate,
          sortOrder,
        );
      case "updatedAt":
        cmp =
          (toDate(a.updatedAt).getTime() - toDate(b.updatedAt).getTime()) *
          factor;
        break;
    }

    if (cmp !== 0) return cmp;
    return a.companyName.localeCompare(b.companyName);
  });

  return copy;
}

/**
 * Returns ordered columns to show on the Kanban board based on showClosed and status filter.
 */
export function getVisibleKanbanStatuses(
  showClosed: boolean,
  statusFilter: ApplicationStatus | "ALL",
): ApplicationStatus[] {
  const columns: ApplicationStatus[] = [...ACTIVE_PIPELINE_STATUSES];
  if (
    showClosed ||
    statusFilter === "REJECTED" ||
    statusFilter === "GHOSTED"
  ) {
    columns.push(...CLOSED_PIPELINE_STATUSES);
  }
  return columns;
}

export const EVENT_TYPE_META: Record<
  ApplicationEventType,
  { label: string; badgeClass: string }
> = {
  APPLIED: {
    label: "Applied",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300",
  },
  RECRUITER_SCREEN: {
    label: "Recruiter Screen",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-300",
  },
  TECHNICAL_TEST: {
    label: "Technical Test",
    badgeClass:
      "border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-900 dark:bg-cyan-950/60 dark:text-cyan-300",
  },
  INTERVIEW: {
    label: "Interview",
    badgeClass:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300",
  },
  FOLLOW_UP: {
    label: "Follow-Up",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
  },
  OFFER: {
    label: "Offer",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  REJECTION: {
    label: "Rejection",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300",
  },
  NOTE: {
    label: "Note",
    badgeClass:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
  },
};

export const MANUAL_EVENT_TYPES: readonly ApplicationEventType[] = [
  "RECRUITER_SCREEN",
  "TECHNICAL_TEST",
  "INTERVIEW",
  "FOLLOW_UP",
  "OFFER",
  "REJECTION",
  "NOTE",
] as const;

export const DOCUMENT_TYPE_META: Record<
  DocumentType,
  { label: string; badgeClass: string }
> = {
  RESUME: {
    label: "Resume",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300",
  },
  COVER_LETTER: {
    label: "Cover Letter",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-300",
  },
  OTHER: {
    label: "Other",
    badgeClass:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
  },
};

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/**
 * Formats a Date or ISO timestamp for timeline entries in UTC calendar precision.
 */
export function formatEventDate(value: Date | string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(toDate(value));
}

export function toIsoDateInputValue(value: Date | string): string {
  return toDate(value).toISOString().slice(0, 10);
}

/**
 * Builds the /api/applications/export URL preserving the active workspace filters and sort order.
 */
export function buildExportCsvHref(filters: {
  q: string;
  status: ApplicationStatus | "ALL";
  workMode: WorkMode | "ALL";
  minPriority: number | null;
  showClosed: boolean;
  sortBy?: TableSortKey;
  sortOrder?: SortDirection;
}): string {
  const params = new URLSearchParams();
  const trimmedQ = filters.q.trim();
  if (trimmedQ) params.set("q", trimmedQ);
  if (filters.status !== "ALL") params.set("status", filters.status);
  if (filters.workMode !== "ALL") params.set("workMode", filters.workMode);
  if (filters.minPriority !== null) {
    params.set("minPriority", String(filters.minPriority));
  }
  if (filters.showClosed) {
    params.set("showClosed", "true");
  }
  if (filters.sortBy) {
    params.set("sortBy", filters.sortBy);
  }
  if (filters.sortOrder) {
    params.set("sortOrder", filters.sortOrder);
  }
  const qs = params.toString();
  return qs ? `/api/applications/export?${qs}` : "/api/applications/export";
}
