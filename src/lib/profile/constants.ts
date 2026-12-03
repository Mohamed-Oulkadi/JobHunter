import type {
  ProfileEntryType,
  SkillCategory,
  SkillProficiency,
} from "@/db/schema/profile";

export const ENTRY_TYPE_META: Record<
  ProfileEntryType,
  { label: string; orgLabel: string; badgeClass: string }
> = {
  WORK: {
    label: "Work Experience",
    orgLabel: "Company",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300",
  },
  PROJECT: {
    label: "Project",
    orgLabel: "Context / Stack",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300",
  },
  EDUCATION: {
    label: "Education",
    orgLabel: "Institution",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
};

export const SKILL_CATEGORY_META: Record<
  SkillCategory,
  { label: string; shortLabel: string }
> = {
  BACKEND: { label: "Backend & Languages", shortLabel: "Backend" },
  FRONTEND: { label: "Frontend & UI", shortLabel: "Frontend" },
  DATABASE: { label: "Databases & Caching", shortLabel: "Database" },
  DEVOPS_CLOUD: { label: "DevOps & Cloud", shortLabel: "DevOps / Cloud" },
  AI_DATA: { label: "AI & Data Engineering", shortLabel: "AI / Data" },
  OTHER: { label: "Tooling & Other", shortLabel: "Other" },
};

export const SKILL_PROFICIENCY_META: Record<
  SkillProficiency,
  { label: string; next: SkillProficiency; badgeClass: string }
> = {
  CORE: {
    label: "Core",
    next: "FAMILIAR",
    badgeClass:
      "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20",
  },
  FAMILIAR: {
    label: "Familiar",
    next: "CORE",
    badgeClass:
      "border-border bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
  },
};

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatExperienceDateRange(
  startDate: string | null,
  endDate: string | null,
  isCurrent: boolean,
): string | null {
  if (!startDate && !endDate && !isCurrent) {
    return null;
  }

  const formatSingle = (iso: string | null): string | null => {
    if (!iso) return null;
    const parsed = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return iso;
    return MONTH_FORMATTER.format(parsed);
  };

  const startLabel = formatSingle(startDate);
  const endLabel = isCurrent ? "Present" : formatSingle(endDate);

  if (startLabel && endLabel) return `${startLabel} – ${endLabel}`;
  if (startLabel) return `Since ${startLabel}`;
  return endLabel;
}
