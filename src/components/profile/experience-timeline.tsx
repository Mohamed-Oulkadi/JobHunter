"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  FolderGit2,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { ProfileEntryType, ProfileExperience } from "@/db/schema/profile";
import {
  deleteExperienceAction,
  reorderExperiencesAction,
} from "@/app/(workspace)/profile/actions";
import {
  ENTRY_TYPE_META,
  formatExperienceDateRange,
} from "@/lib/profile/constants";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ExperienceDialog } from "./experience-dialog";

interface ExperienceTimelineProps {
  experiences: ProfileExperience[];
  onExperienceCreated: (created: ProfileExperience) => void;
  onExperienceUpdated: (updated: ProfileExperience) => void;
  onExperienceDeleted: (experienceId: string) => void;
  onExperiencesReordered: (reordered: ProfileExperience[]) => void;
}

function getEntryIcon(entryType: ProfileEntryType) {
  switch (entryType) {
    case "PROJECT":
      return FolderGit2;
    case "EDUCATION":
      return GraduationCap;
    default:
      return Briefcase;
  }
}

export function ExperienceTimeline({
  experiences,
  onExperienceCreated,
  onExperienceUpdated,
  onExperienceDeleted,
  onExperiencesReordered,
}: ExperienceTimelineProps) {
  const [filter, setFilter] = useState<"ALL" | ProfileEntryType>("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingExperience, setEditingExperience] =
    useState<ProfileExperience | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProfileExperience | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReordering, setIsReordering] = useState(false);

  const counts = useMemo(() => {
    let work = 0;
    let project = 0;
    let education = 0;
    for (const item of experiences) {
      if (item.entryType === "WORK") work += 1;
      else if (item.entryType === "PROJECT") project += 1;
      else education += 1;
    }
    return { all: experiences.length, work, project, education };
  }, [experiences]);

  const visibleExperiences = useMemo(() => {
    if (filter === "ALL") return experiences;
    return experiences.filter((item) => item.entryType === filter);
  }, [experiences, filter]);

  const handleMove = async (experienceId: string, direction: -1 | 1) => {
    const visibleIndex = visibleExperiences.findIndex(
      (item) => item.id === experienceId,
    );
    const swapTarget = visibleExperiences[visibleIndex + direction];
    if (!swapTarget) return;

    const fullCopy = [...experiences];
    const indexA = fullCopy.findIndex((item) => item.id === experienceId);
    const indexB = fullCopy.findIndex((item) => item.id === swapTarget.id);
    if (indexA === -1 || indexB === -1) return;

    [fullCopy[indexA], fullCopy[indexB]] = [fullCopy[indexB], fullCopy[indexA]];
    const orderedIds = fullCopy.map((item) => item.id);

    setIsReordering(true);
    try {
      const result = await reorderExperiencesAction({ orderedIds });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onExperiencesReordered(result.data);
    } finally {
      setIsReordering(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const result = await deleteExperienceAction(deleteTarget.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onExperienceDeleted(deleteTarget.id);
      toast.success(`Removed "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Card data-testid="experience-timeline-card">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Briefcase className="size-4 text-primary" />
              Experience, Projects & Education
            </CardTitle>
            <CardDescription className="mt-1">
              Structured bullet library that keeps achievement impact and tech stack tags ready for tailoring.
            </CardDescription>
          </div>

          <Button
            type="button"
            onClick={() => {
              setEditingExperience(null);
              setDialogOpen(true);
            }}
            data-testid="add-experience-btn"
          >
            <Plus className="size-4" />
            Add Entry
          </Button>
        </div>

        <div
          role="group"
          aria-label="Filter experience entries"
          className="mt-3 inline-flex w-fit flex-wrap items-center rounded-md border bg-muted/40 p-0.5 text-xs"
        >
          {(
            [
              { key: "ALL", label: `All (${counts.all})` },
              { key: "WORK", label: `Work (${counts.work})` },
              { key: "PROJECT", label: `Projects (${counts.project})` },
              { key: "EDUCATION", label: `Education (${counts.education})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={cn(
                "rounded-xs px-2.5 py-1 font-medium transition-colors",
                filter === tab.key
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {visibleExperiences.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            {experiences.length === 0
              ? "No experience entries yet. Add your first work role, project, or degree above."
              : "No entries match this filter."}
          </div>
        ) : (
          <div className="space-y-3">
            {visibleExperiences.map((exp, idx) => {
              const Icon = getEntryIcon(exp.entryType);
              const meta = ENTRY_TYPE_META[exp.entryType];
              const dateRange = formatExperienceDateRange(
                exp.startDate,
                exp.endDate,
                exp.isCurrent,
              );

              return (
                <article
                  key={exp.id}
                  data-testid={`experience-item-${exp.id}`}
                  className="rounded-lg border bg-background p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn("gap-1 text-[11px]", meta.badgeClass)}
                        >
                          <Icon className="size-3" />
                          {meta.label}
                        </Badge>
                        {dateRange ? (
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {dateRange}
                          </span>
                        ) : null}
                      </div>

                      <h4 className="text-base font-semibold text-foreground">
                        {exp.title}
                      </h4>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {exp.organization ? (
                          <span className="font-medium text-foreground/80">
                            {exp.organization}
                          </span>
                        ) : null}
                        {exp.location ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3" />
                            {exp.location}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        disabled={idx === 0 || isReordering}
                        onClick={() => handleMove(exp.id, -1)}
                        aria-label={`Move ${exp.title} up`}
                      >
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        disabled={
                          idx === visibleExperiences.length - 1 || isReordering
                        }
                        onClick={() => handleMove(exp.id, 1)}
                        aria-label={`Move ${exp.title} down`}
                      >
                        <ArrowDown className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onClick={() => {
                          setEditingExperience(exp);
                          setDialogOpen(true);
                        }}
                        aria-label={`Edit ${exp.title}`}
                        data-testid={`edit-experience-${exp.id}`}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteTarget(exp)}
                        aria-label={`Delete ${exp.title}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  {exp.bullets.length > 0 ? (
                    <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                      {exp.bullets.map((bullet, bulletIdx) => (
                        <li key={bulletIdx}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}

                  {exp.skillsUsed.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-2.5">
                      {exp.skillsUsed.map((tag) => (
                        <Badge
                          key={tag}
                          variant="secondary"
                          className="text-[11px] font-normal"
                        >
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </CardContent>

      <ExperienceDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        experience={editingExperience}
        onSaved={(saved, mode) => {
          if (mode === "create") {
            onExperienceCreated(saved);
          } else {
            onExperienceUpdated(saved);
          }
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete experience entry?"
        description={`Remove "${deleteTarget?.title ?? ""}" and all its bullet points from your Master Career Profile?`}
        confirmLabel="Delete"
        variant="destructive"
        pending={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  );
}
