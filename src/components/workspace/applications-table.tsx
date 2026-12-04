"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  SearchX,
} from "lucide-react";
import {
  STATUS_META,
  WORK_MODE_META,
  formatIsoCalendarDate,
  formatSalaryRange,
  formatShortTimestamp,
  getApplicationWarning,
  getMatchScoreMeta,
  type SortDirection,
  type TableSortKey,
} from "@/lib/workspace/constants";
import type { JobApplicationListItem } from "@/server/services/application.service";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PriorityStars } from "@/components/workspace/application-card";

interface ApplicationsTableProps {
  applications: JobApplicationListItem[];
  sortBy: TableSortKey;
  sortOrder: SortDirection;
  selectedAppId: string | null;
  todayIso: string;
  referenceNowMs: number;
  hasActiveFilters: boolean;
  onSortChange: (column: TableSortKey) => void;
  onSelectApplication: (applicationId: string) => void;
  onClearFilters: () => void;
  onAddApplicationClick: () => void;
}

function SortableColumnHeader({
  label,
  column,
  activeColumn,
  sortOrder,
  onSort,
}: {
  label: string;
  column: TableSortKey;
  activeColumn: TableSortKey;
  sortOrder: SortDirection;
  onSort: (column: TableSortKey) => void;
}) {
  const isActive = activeColumn === column;
  const Icon = !isActive
    ? ArrowUpDown
    : sortOrder === "asc"
      ? ArrowUp
      : ArrowDown;

  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      className={cn(
        "inline-flex items-center gap-1 font-medium transition-colors hover:text-foreground",
        isActive ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <span>{label}</span>
      <Icon className="size-3.5 shrink-0" />
    </button>
  );
}

export function ApplicationsTable({
  applications,
  sortBy,
  sortOrder,
  selectedAppId,
  todayIso,
  referenceNowMs,
  hasActiveFilters,
  onSortChange,
  onSelectApplication,
  onClearFilters,
  onAddApplicationClick,
}: ApplicationsTableProps) {
  if (applications.length === 0) {
    return (
      <div
        data-testid="table-empty-state"
        className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-background px-6 py-16 text-center"
      >
        <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <SearchX className="size-5" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-foreground">
          No applications match your current filters
        </h3>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
          {hasActiveFilters
            ? "Try adjusting your search query, status, work mode, or priority filters."
            : "Start tracking roles in your pipeline by adding your first job application."}
        </p>
        <div className="mt-4 flex items-center gap-2">
          {hasActiveFilters ? (
            <Button type="button" variant="outline" size="sm" onClick={onClearFilters}>
              Clear filters
            </Button>
          ) : null}
          <Button type="button" size="sm" onClick={onAddApplicationClick}>
            + Add Application
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-background shadow-2xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            <TableHead>
              <SortableColumnHeader
                label="Company"
                column="companyName"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
            <TableHead>
              <SortableColumnHeader
                label="Role"
                column="roleTitle"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
            <TableHead>
              <SortableColumnHeader
                label="Status"
                column="status"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
            <TableHead>
              <SortableColumnHeader
                label="Match %"
                column="matchScore"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
            <TableHead>Work Mode</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Salary Range</TableHead>
            <TableHead>
              <SortableColumnHeader
                label="Priority"
                column="priorityRating"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
            <TableHead>
              <SortableColumnHeader
                label="Applied Date"
                column="appliedDate"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
            <TableHead>
              <SortableColumnHeader
                label="Next Follow-Up"
                column="nextFollowUpDate"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
            <TableHead>
              <SortableColumnHeader
                label="Updated"
                column="updatedAt"
                activeColumn={sortBy}
                sortOrder={sortOrder}
                onSort={onSortChange}
              />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {applications.map((app) => {
            const statusMeta = STATUS_META[app.status];
            const workModeMeta = WORK_MODE_META[app.workMode];
            const salary = formatSalaryRange(
              app.salaryMin,
              app.salaryMax,
              app.currency,
            );
            const applied = formatIsoCalendarDate(app.appliedDate);
            const nextFollowUp = formatIsoCalendarDate(app.nextFollowUpDate);
            const warning = getApplicationWarning(app, todayIso, referenceNowMs);
            const scoreMeta =
              app.matchScore !== null
                ? getMatchScoreMeta(app.matchScore)
                : null;
            const isSelected = selectedAppId === app.id;

            return (
              <TableRow
                key={app.id}
                data-testid={`table-row-${app.id}`}
                data-state={isSelected ? "selected" : undefined}
                tabIndex={0}
                onClick={() => onSelectApplication(app.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectApplication(app.id);
                  }
                }}
                className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <TableCell className="font-medium text-foreground">
                  {app.companyName}
                </TableCell>
                <TableCell className="max-w-[260px] truncate text-muted-foreground">
                  {app.roleTitle}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={statusMeta.badgeClass}>
                    {statusMeta.label}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {scoreMeta ? (
                    <Badge
                      variant="outline"
                      data-testid={`table-match-score-${app.id}`}
                      className={cn("tabular-nums", scoreMeta.badgeClass)}
                    >
                      {scoreMeta.compactLabel}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={workModeMeta.badgeClass}>
                    {workModeMeta.label}
                  </Badge>
                </TableCell>
                <TableCell className="max-w-[180px] truncate text-muted-foreground">
                  {app.location ?? "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                  {salary ?? "—"}
                </TableCell>
                <TableCell>
                  <PriorityStars rating={app.priorityRating} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                  {applied ?? "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {nextFollowUp ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1",
                        warning && warning.reason !== "stale_applied"
                          ? "font-medium text-amber-700 dark:text-amber-300"
                          : "text-muted-foreground",
                      )}
                    >
                      {warning && warning.reason !== "stale_applied" ? (
                        <AlertTriangle className="size-3.5 shrink-0" />
                      ) : null}
                      <span>{nextFollowUp}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                  {formatShortTimestamp(app.updatedAt)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
