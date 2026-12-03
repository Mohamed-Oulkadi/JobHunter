"use client";

import {
  Download,
  KanbanSquare,
  Plus,
  Search,
  TableProperties,
  X,
} from "lucide-react";
import type { ApplicationStatus, WorkMode } from "@/db/schema";
import {
  ALL_PIPELINE_STATUSES,
  buildExportCsvHref,
  STATUS_META,
  WORK_MODE_META,
  type WorkspaceFilters,
  type WorkspaceViewMode,
} from "@/lib/workspace/constants";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

interface WorkspaceToolbarProps {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  filters: WorkspaceFilters;
  onStatusChange: (value: ApplicationStatus | "ALL") => void;
  onWorkModeChange: (value: WorkMode | "ALL") => void;
  onMinPriorityChange: (value: number | null) => void;
  onShowClosedChange: (checked: boolean) => void;
  onViewChange: (view: WorkspaceViewMode) => void;
  onClearFilters: () => void;
  onAddApplicationClick: () => void;
  totalFilteredCount: number;
  totalCount: number;
}

export function WorkspaceToolbar({
  searchInput,
  onSearchInputChange,
  filters,
  onStatusChange,
  onWorkModeChange,
  onMinPriorityChange,
  onShowClosedChange,
  onViewChange,
  onClearFilters,
  onAddApplicationClick,
  totalFilteredCount,
  totalCount,
}: WorkspaceToolbarProps) {
  const hasActiveFilters =
    searchInput.trim().length > 0 ||
    filters.status !== "ALL" ||
    filters.workMode !== "ALL" ||
    filters.minPriority !== null;

  const exportCsvHref = buildExportCsvHref({
    q: searchInput,
    status: filters.status,
    workMode: filters.workMode,
    minPriority: filters.minPriority,
    showClosed: filters.showClosed,
    ...(filters.view === "table"
      ? { sortBy: filters.sortBy, sortOrder: filters.sortOrder }
      : {}),
  });

  return (
    <section
      aria-label="Workspace controls and filters"
      className="flex flex-col gap-3 rounded-xl border bg-background p-3 shadow-2xs"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="workspace-search"
              name="q"
              type="text"
              aria-label="Search applications"
              placeholder="Search company, role, or location..."
              value={searchInput}
              onChange={(e) => onSearchInputChange(e.target.value)}
              className="pr-8 pl-9"
            />
            {searchInput.length > 0 ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchInputChange("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>

          <Select
            value={filters.status}
            onValueChange={(val) =>
              onStatusChange(val as ApplicationStatus | "ALL")
            }
          >
            <SelectTrigger
              aria-label="Filter by status"
              className="w-[165px]"
            >
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {ALL_PIPELINE_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {STATUS_META[status].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={filters.workMode}
            onValueChange={(val) => onWorkModeChange(val as WorkMode | "ALL")}
          >
            <SelectTrigger
              aria-label="Filter by work mode"
              className="w-[140px]"
            >
              <SelectValue placeholder="All modes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All modes</SelectItem>
              {(["REMOTE", "HYBRID", "ONSITE"] as const).map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {WORK_MODE_META[mode].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={
              filters.minPriority !== null ? String(filters.minPriority) : "ALL"
            }
            onValueChange={(val) =>
              onMinPriorityChange(val === "ALL" ? null : Number(val))
            }
          >
            <SelectTrigger
              aria-label="Filter by minimum priority"
              className="w-[155px]"
            >
              <SelectValue placeholder="Any priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Any priority</SelectItem>
              <SelectItem value="5">5 stars</SelectItem>
              <SelectItem value="4">4+ stars</SelectItem>
              <SelectItem value="3">3+ stars</SelectItem>
              <SelectItem value="2">2+ stars</SelectItem>
              <SelectItem value="1">1+ stars</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearFilters}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
              Clear filters
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 xl:justify-end">
          <div className="flex items-center gap-2">
            <Switch
              id="show-closed-toggle"
              checked={filters.showClosed}
              onCheckedChange={onShowClosedChange}
            />
            <Label
              htmlFor="show-closed-toggle"
              className="cursor-pointer text-xs font-medium text-muted-foreground select-none"
            >
              Show Rejected &amp; Ghosted
            </Label>
          </div>

          <div
            role="group"
            aria-label="View mode"
            className="inline-flex items-center rounded-lg border bg-muted/50 p-0.5"
          >
            <button
              type="button"
              aria-pressed={filters.view === "kanban"}
              onClick={() => onViewChange("kanban")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                filters.view === "kanban"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <KanbanSquare className="size-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              aria-pressed={filters.view === "table"}
              onClick={() => onViewChange("table")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                filters.view === "table"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <TableProperties className="size-3.5" />
              <span>Table</span>
            </button>
          </div>

          <a
            href={exportCsvHref}
            download
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download className="size-4" />
            Export CSV
          </a>

          <Button type="button" size="sm" onClick={onAddApplicationClick}>
            <Plus className="size-4" />
            Add Application
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between border-t pt-2 text-xs text-muted-foreground">
        <span>
          Showing <strong className="font-medium text-foreground">{totalFilteredCount}</strong> of{" "}
          <strong className="font-medium text-foreground">{totalCount}</strong> applications
          {!filters.showClosed && filters.status === "ALL"
            ? " (Rejected & Ghosted hidden)"
            : ""}
        </span>
      </div>
    </section>
  );
}
