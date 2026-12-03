"use client";

import { useMemo, useState, useTransition } from "react";
import { Layers, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  SKILL_CATEGORIES,
  SKILL_PROFICIENCIES,
  type ProfileSkill,
  type SkillCategory,
  type SkillProficiency,
} from "@/db/schema/profile";
import {
  addSkillsAction,
  deleteSkillAction,
  updateSkillAction,
} from "@/app/(workspace)/profile/actions";
import {
  SKILL_CATEGORY_META,
  SKILL_PROFICIENCY_META,
} from "@/lib/profile/constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface SkillsMatrixProps {
  skills: ProfileSkill[];
  onSkillsAdded: (added: ProfileSkill[]) => void;
  onSkillUpdated: (updated: ProfileSkill) => void;
  onSkillDeleted: (skillId: string) => void;
}

export function SkillsMatrix({
  skills,
  onSkillsAdded,
  onSkillUpdated,
  onSkillDeleted,
}: SkillsMatrixProps) {
  const [skillsText, setSkillsText] = useState("");
  const [category, setCategory] = useState<SkillCategory>("BACKEND");
  const [proficiency, setProficiency] = useState<SkillProficiency>("CORE");
  const [proficiencyFilter, setProficiencyFilter] = useState<
    "ALL" | SkillProficiency
  >("ALL");
  const [busySkillId, setBusySkillId] = useState<string | null>(null);
  const [isAdding, startAddTransition] = useTransition();

  const groupedSkills = useMemo(() => {
    const filtered =
      proficiencyFilter === "ALL"
        ? skills
        : skills.filter((s) => s.proficiency === proficiencyFilter);

    const groups = new Map<SkillCategory, ProfileSkill[]>();
    for (const cat of SKILL_CATEGORIES) {
      groups.set(cat, []);
    }
    for (const skill of filtered) {
      groups.get(skill.category)?.push(skill);
    }
    return groups;
  }, [skills, proficiencyFilter]);

  const coreCount = useMemo(
    () => skills.filter((s) => s.proficiency === "CORE").length,
    [skills],
  );
  const familiarCount = skills.length - coreCount;

  const handleAddSkills = (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillsText.trim()) {
      toast.error("Enter one or more comma-separated skills.");
      return;
    }

    startAddTransition(async () => {
      const result = await addSkillsAction({
        skillsText,
        category,
        proficiency,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      const { added, skipped } = result.data;
      if (added.length > 0) {
        onSkillsAdded(added);
        setSkillsText("");
        if (skipped.length > 0) {
          toast.success(
            `Added ${added.length} skill${added.length === 1 ? "" : "s"} (skipped ${skipped.length} duplicate${skipped.length === 1 ? "" : "s"}).`,
          );
        } else {
          toast.success(
            `Added ${added.length} skill${added.length === 1 ? "" : "s"}.`,
          );
        }
      } else {
        toast.info(
          `Skipped ${skipped.length} duplicate skill${skipped.length === 1 ? "" : "s"} already in your inventory.`,
        );
      }
    });
  };

  const handleToggleProficiency = async (skill: ProfileSkill) => {
    const nextProficiency = SKILL_PROFICIENCY_META[skill.proficiency].next;
    setBusySkillId(skill.id);
    try {
      const result = await updateSkillAction(skill.id, {
        proficiency: nextProficiency,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onSkillUpdated(result.data);
    } finally {
      setBusySkillId(null);
    }
  };

  const handleDeleteSkill = async (skill: ProfileSkill) => {
    setBusySkillId(skill.id);
    try {
      const result = await deleteSkillAction(skill.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onSkillDeleted(skill.id);
      toast.success(`Removed "${skill.name}".`);
    } finally {
      setBusySkillId(null);
    }
  };

  return (
    <Card data-testid="skills-matrix-card">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Layers className="size-4 text-primary" />
              Skills Matrix
            </CardTitle>
            <CardDescription className="mt-1">
              Normalized inventory grouped by domain. Click a skill&apos;s proficiency badge to toggle Core vs. Familiar.
            </CardDescription>
          </div>

          <div
            role="group"
            aria-label="Filter skills by proficiency"
            className="inline-flex items-center rounded-md border bg-muted/40 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => setProficiencyFilter("ALL")}
              className={cn(
                "rounded-xs px-2.5 py-1 font-medium transition-colors",
                proficiencyFilter === "ALL"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({skills.length})
            </button>
            <button
              type="button"
              onClick={() => setProficiencyFilter("CORE")}
              className={cn(
                "rounded-xs px-2.5 py-1 font-medium transition-colors",
                proficiencyFilter === "CORE"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Core ({coreCount})
            </button>
            <button
              type="button"
              onClick={() => setProficiencyFilter("FAMILIAR")}
              className={cn(
                "rounded-xs px-2.5 py-1 font-medium transition-colors",
                proficiencyFilter === "FAMILIAR"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Familiar ({familiarCount})
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <form
          onSubmit={handleAddSkills}
          className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:items-center"
        >
          <Input
            id="quick-add-skills-input"
            aria-label="Add comma-separated skills"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="Quick-add comma-separated skills (e.g., Rust, GraphQL, Terraform)"
            className="flex-1 bg-background"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={category}
              onValueChange={(value) => setCategory(value as SkillCategory)}
            >
              <SelectTrigger
                aria-label="Skill category"
                className="w-[155px] bg-background"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SKILL_CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {SKILL_CATEGORY_META[cat].shortLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={proficiency}
              onValueChange={(value) =>
                setProficiency(value as SkillProficiency)
              }
            >
              <SelectTrigger
                aria-label="Skill proficiency"
                className="w-[120px] bg-background"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SKILL_PROFICIENCIES.map((prof) => (
                  <SelectItem key={prof} value={prof}>
                    {SKILL_PROFICIENCY_META[prof].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="submit"
              disabled={isAdding}
              data-testid="add-skills-btn"
            >
              {isAdding ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              Add Skills
            </Button>
          </div>
        </form>

        {skills.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No skills added yet. Enter comma-separated technologies above to build your inventory.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {SKILL_CATEGORIES.map((cat) => {
              const items = groupedSkills.get(cat) ?? [];
              if (items.length === 0) {
                return null;
              }
              return (
                <div
                  key={cat}
                  className="rounded-lg border bg-background/80 p-3.5"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {SKILL_CATEGORY_META[cat].label}
                    </h4>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {items.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {items.map((skill) => {
                      const profMeta = SKILL_PROFICIENCY_META[skill.proficiency];
                      const isBusy = busySkillId === skill.id;
                      return (
                        <div
                          key={skill.id}
                          data-testid={`skill-chip-${skill.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                          className="inline-flex items-center gap-1 rounded-md border bg-muted/30 py-0.5 pr-1 pl-2 text-xs"
                        >
                          <span className="font-medium text-foreground">
                            {skill.name}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleProficiency(skill)}
                            title={`Click to mark as ${SKILL_PROFICIENCY_META[profMeta.next].label}`}
                            className={cn(
                              "rounded-xs border px-1.5 py-0 text-[10px] font-medium transition-colors",
                              profMeta.badgeClass,
                            )}
                          >
                            {profMeta.label}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteSkill(skill)}
                            aria-label={`Remove skill ${skill.name}`}
                            className="rounded-xs p-0.5 text-muted-foreground hover:bg-background hover:text-destructive"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
