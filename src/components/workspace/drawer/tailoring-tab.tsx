"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  analyzeApplicationFitAction,
  generateTailoringDraftsAction,
  promoteMissingSkillAction,
  saveTailoringDraftsAction,
} from "@/app/(workspace)/actions";
import {
  SKILL_CATEGORIES,
  SKILL_PROFICIENCIES,
  type SkillCategory,
  type SkillProficiency,
} from "@/db/schema/profile";
import {
  SKILL_CATEGORY_META,
  SKILL_PROFICIENCY_META,
} from "@/lib/profile/constants";
import { getMatchScoreMeta } from "@/lib/workspace/constants";
import { HighlightedText } from "@/components/matching/highlighted-text";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ApplicationTailoringState } from "@/server/services";

interface TailoringTabProps {
  applicationId: string;
  hasJobDescription: boolean;
  tailoring: ApplicationTailoringState | null;
  onJumpToOverview: () => void;
  onTailoringUpdated: (state: ApplicationTailoringState) => void;
}

const DATABASE_SKILLS = new Set([
  "PostgreSQL",
  "SQL",
  "Redis",
  "MongoDB",
  "Drizzle ORM",
  "Prisma",
]);

const FRONTEND_SKILLS = new Set(["React", "Next.js", "Tailwind CSS"]);

const DEVOPS_SKILLS = new Set([
  "Docker",
  "Kubernetes",
  "AWS",
  "GCP",
  "Azure",
  "Terraform",
  "Linux",
  "CI/CD",
]);

const OTHER_SKILLS = new Set(["Git", "Vitest", "Playwright", "Agile"]);

function inferDefaultSkillCategory(skillName: string): SkillCategory {
  if (DATABASE_SKILLS.has(skillName)) return "DATABASE";
  if (FRONTEND_SKILLS.has(skillName)) return "FRONTEND";
  if (DEVOPS_SKILLS.has(skillName)) return "DEVOPS_CLOUD";
  if (OTHER_SKILLS.has(skillName)) return "OTHER";
  return "BACKEND";
}

export function TailoringTab({
  applicationId,
  hasJobDescription,
  tailoring,
  onJumpToOverview,
  onTailoringUpdated,
}: TailoringTabProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [manualEditorOpened, setManualEditorOpened] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [promotingSkill, setPromotingSkill] = useState<string | null>(null);
  const [promoteCategory, setPromoteCategory] = useState<SkillCategory>("BACKEND");
  const [promoteProficiency, setPromoteProficiency] =
    useState<SkillProficiency>("FAMILIAR");
  const [promotingBusy, setPromotingBusy] = useState(false);

  const persistedSummary = tailoring?.drafts?.tailoredSummary ?? "";
  const persistedCoverLetter = tailoring?.drafts?.coverLetterDraft ?? "";
  const serverRevisionKey = `${tailoring?.updatedAt ? String(tailoring.updatedAt) : "none"}|${persistedSummary}|${persistedCoverLetter}`;

  const [draftEdits, setDraftEdits] = useState<{
    revisionKey: string;
    summary?: string;
    coverLetter?: string;
  } | null>(null);

  const activeEdits =
    draftEdits?.revisionKey === serverRevisionKey ? draftEdits : null;
  const summaryValue = activeEdits?.summary ?? persistedSummary;
  const coverLetterValue = activeEdits?.coverLetter ?? persistedCoverLetter;

  const hasUnsavedDraftChanges =
    activeEdits !== null &&
    ((activeEdits.summary !== undefined &&
      activeEdits.summary !== persistedSummary) ||
      (activeEdits.coverLetter !== undefined &&
        activeEdits.coverLetter !== persistedCoverLetter));

  async function handleAnalyzeFit() {
    setAnalyzing(true);
    try {
      const result = await analyzeApplicationFitAction(applicationId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onTailoringUpdated(result.data);
      toast.success(`Fit analyzed — ${result.data.fit.matchScore}% match`);
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleGenerateDrafts() {
    setGenerating(true);
    try {
      const result = await generateTailoringDraftsAction(applicationId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setDraftEdits(null);
      setManualEditorOpened(false);
      onTailoringUpdated(result.data);
      toast.success("Tailored summary and cover letter drafted");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveDrafts() {
    setSavingDrafts(true);
    try {
      const result = await saveTailoringDraftsAction({
        applicationId,
        tailoredSummary: summaryValue,
        coverLetterDraft: coverLetterValue,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setDraftEdits(null);
      onTailoringUpdated(result.data);
      toast.success("Tailored drafts saved");
    } finally {
      setSavingDrafts(false);
    }
  }

  function openPromotePopover(skill: string) {
    if (promotingSkill === skill) {
      setPromotingSkill(null);
      return;
    }
    setPromotingSkill(skill);
    setPromoteCategory(inferDefaultSkillCategory(skill));
    setPromoteProficiency("FAMILIAR");
  }

  async function handlePromoteSkill() {
    if (!promotingSkill) return;
    setPromotingBusy(true);
    try {
      const result = await promoteMissingSkillAction({
        applicationId,
        skillName: promotingSkill,
        category: promoteCategory,
        proficiency: promoteProficiency,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const addedName = promotingSkill;
      setPromotingSkill(null);
      onTailoringUpdated(result.data);
      toast.success(
        `Added "${addedName}" to Career Profile (${result.data.fit.matchScore}% match)`,
      );
    } finally {
      setPromotingBusy(false);
    }
  }

  async function handleCopyText(key: string, value: string, label: string) {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(`${label} copied to clipboard`);
      setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    } catch {
      toast.error("Clipboard copy is unavailable in this browser context");
    }
  }

  if (!tailoring) {
    if (!hasJobDescription) {
      return (
        <div
          data-testid="tailoring-empty-jd"
          className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-muted/20 p-8 text-center"
        >
          <AlertCircle className="size-6 text-amber-500" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">
              Add a job description to unlock fit analysis
            </h3>
            <p className="max-w-md text-xs text-muted-foreground">
              Save the full job posting text in Overview &amp; Job Snapshot so the
              analyzer can extract required keywords, compute your Match Score, and
              recommend tailored bullets.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="jump-to-overview-btn"
            onClick={onJumpToOverview}
          >
            Go to Overview &amp; Add JD
          </Button>
        </div>
      );
    }

    return (
      <div
        data-testid="tailoring-unanalyzed"
        className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-muted/20 p-8 text-center"
      >
        <Sparkles className="size-6 text-primary" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">Ready to analyze job fit</h3>
          <p className="max-w-md text-xs text-muted-foreground">
            Compare this posting against your Master Career Profile to uncover skill
            gaps, rank high-impact resume bullets, and draft role-specific materials.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          data-testid="analyze-job-fit-btn"
          onClick={handleAnalyzeFit}
          disabled={analyzing}
        >
          {analyzing ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4" />
          )}
          Analyze Job Fit
        </Button>
      </div>
    );
  }

  const { fit, recommendedBulletDetails } = tailoring;
  const scoreMeta = getMatchScoreMeta(fit.matchScore);
  const showDraftEditor = tailoring.drafts !== null || manualEditorOpened;

  return (
    <div className="space-y-6">
      {/* Context warnings */}
      {!hasJobDescription || !tailoring.hasProfileContent ? (
        <div className="space-y-2">
          {!hasJobDescription ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>
                  The job description snapshot is currently empty. Add posting
                  text on Overview before re-analyzing.
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onJumpToOverview}
              >
                Go to Overview
              </Button>
            </div>
          ) : null}

          {!tailoring.hasProfileContent ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-300/70 bg-blue-50/70 px-3 py-2.5 text-xs text-blue-900 dark:border-blue-800/70 dark:bg-blue-950/30 dark:text-blue-200">
              <span>
                Add your skills and experience bullets in Master Career Profile to
                unlock matched highlights and grounded drafts.
              </span>
              <Link
                href="/profile"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Open Career Profile
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Match Score Card */}
      <section className="space-y-3 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-semibold">Keyword Fit Score</h3>
            <Badge
              variant="outline"
              data-testid="tailoring-match-score"
              className={scoreMeta.badgeClass}
            >
              {scoreMeta.label}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground">
              Engine: {tailoring.providerName}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="reanalyze-fit-btn"
              onClick={handleAnalyzeFit}
              disabled={analyzing || !hasJobDescription}
              className="h-7 px-2 text-xs"
            >
              {analyzing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              Re-analyze
            </Button>
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full transition-all ${scoreMeta.barClass}`}
            style={{ width: `${fit.matchScore}%` }}
          />
        </div>

        <p className="text-xs text-muted-foreground">
          {fit.extractedKeywords.length > 0
            ? `Matched ${fit.matchedSkills.length} of ${fit.extractedKeywords.length} detected canonical skills from the role title and job description.`
            : "No dictionary technologies detected yet in the role title or saved job description."}
        </p>

        <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-foreground">
              Matched Skills ({fit.matchedSkills.length})
            </p>
            {fit.matchedSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {fit.matchedSkills.map((skill) => (
                  <Badge
                    key={skill}
                    variant="outline"
                    data-testid={`matched-skill-badge-${skill}`}
                    className="border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs italic text-muted-foreground">
                No matching skills found yet.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-foreground">
                Missing / Gap Keywords ({fit.missingSkills.length})
              </p>
              {fit.missingSkills.length > 0 ? (
                <span className="text-[11px] text-muted-foreground">
                  Click a skill to add to profile
                </span>
              ) : null}
            </div>
            {fit.missingSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {fit.missingSkills.map((skill) => {
                  const isActive = promotingSkill === skill;
                  return (
                    <button
                      key={skill}
                      type="button"
                      data-testid={`missing-skill-chip-${skill}`}
                      aria-expanded={isActive}
                      onClick={() => openPromotePopover(skill)}
                      className={`inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isActive
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:border-foreground/40 hover:bg-muted/60 hover:text-foreground"
                      }`}
                    >
                      <Plus className="size-3 shrink-0" />
                      <span>{skill}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs italic text-muted-foreground">
                {fit.extractedKeywords.length > 0
                  ? "No missing keywords detected."
                  : "Save a job description to check skill gaps."}
              </p>
            )}
          </div>
        </div>

        {/* Inline Promote-to-Profile Confirmation Popover */}
        {promotingSkill ? (
          <div
            role="dialog"
            aria-label={`Add ${promotingSkill} to Career Profile`}
            data-testid="promote-skill-popover"
            className="mt-3 space-y-3 rounded-lg border bg-background p-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">
                Add &ldquo;{promotingSkill}&rdquo; to Master Career Profile
              </p>
              <button
                type="button"
                aria-label="Close skill popover"
                onClick={() => setPromotingSkill(null)}
                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="promote-skill-category" className="text-xs">
                  Category
                </Label>
                <Select
                  value={promoteCategory}
                  onValueChange={(value) =>
                    setPromoteCategory(value as SkillCategory)
                  }
                >
                  <SelectTrigger
                    id="promote-skill-category"
                    className="h-8 text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SKILL_CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>
                        {SKILL_CATEGORY_META[category].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="promote-skill-proficiency" className="text-xs">
                  Proficiency
                </Label>
                <Select
                  value={promoteProficiency}
                  onValueChange={(value) =>
                    setPromoteProficiency(value as SkillProficiency)
                  }
                >
                  <SelectTrigger
                    id="promote-skill-proficiency"
                    className="h-8 text-xs"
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
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setPromotingSkill(null)}
                disabled={promotingBusy}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs"
                data-testid="confirm-promote-skill-btn"
                onClick={handlePromoteSkill}
                disabled={promotingBusy}
              >
                {promotingBusy ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Plus className="size-3.5" />
                )}
                Add &amp; Refresh Fit
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Recommended Bullets */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            Recommended Experience Bullets ({recommendedBulletDetails.length})
          </h3>
          <span className="text-xs text-muted-foreground">
            Ranked by job keyword overlap
          </span>
        </div>

        {recommendedBulletDetails.length > 0 ? (
          <ul className="space-y-2.5">
            {recommendedBulletDetails.map((item) => {
              const copyKey = `bullet-${item.experienceId}-${item.bulletIndex}`;
              return (
                <li
                  key={copyKey}
                  className="rounded-lg border bg-background p-3 text-sm"
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <Badge variant="secondary" className="text-[10px]">
                        {item.entryType}
                      </Badge>
                      <span className="font-medium text-foreground">
                        {item.experienceTitle}
                      </span>
                      {item.organization ? (
                        <span>· {item.organization}</span>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() =>
                        handleCopyText(
                          copyKey,
                          item.bulletText,
                          "Experience bullet",
                        )
                      }
                    >
                      {copiedKey === copyKey ? (
                        <Check className="size-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                      Copy
                    </Button>
                  </div>
                  <p className="text-sm leading-relaxed text-foreground">
                    <HighlightedText
                      text={item.bulletText}
                      terms={item.matchedKeywords}
                    />
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
            No matching experience bullets scored for this role yet. Make sure
            your profile bullets reference technologies required by this posting.
          </div>
        )}
      </section>

      {/* Tailored Drafts Studio */}
      <section className="space-y-4 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <FileText className="size-4" />
                Tailored Summary &amp; Cover Letter Draft
              </h3>
              {showDraftEditor ? (
                hasUnsavedDraftChanges ? (
                  <Badge
                    variant="outline"
                    className="border-amber-300 bg-amber-50 text-[10px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                  >
                    Unsaved edits
                  </Badge>
                ) : tailoring.drafts ? (
                  <Badge
                    variant="outline"
                    className="border-emerald-300 bg-emerald-50 text-[10px] text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    Saved
                  </Badge>
                ) : null
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Grounded strictly in your saved career profile and verified match keywords.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showDraftEditor ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="save-tailoring-drafts-btn"
                onClick={handleSaveDrafts}
                disabled={savingDrafts || !hasUnsavedDraftChanges}
              >
                {savingDrafts ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                Save Drafts
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              data-testid="generate-drafts-btn"
              onClick={handleGenerateDrafts}
              disabled={generating || !hasJobDescription}
            >
              {generating ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              {tailoring.drafts ? "Regenerate Drafts" : "Generate Tailored Drafts"}
            </Button>
          </div>
        </div>

        {showDraftEditor ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="tailored-summary-draft">Tailored Summary</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() =>
                    handleCopyText("summary", summaryValue, "Tailored summary")
                  }
                >
                  {copiedKey === "summary" ? (
                    <Check className="size-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  Copy
                </Button>
              </div>
              <Textarea
                id="tailored-summary-draft"
                rows={4}
                value={summaryValue}
                onChange={(e) =>
                  setDraftEdits((prev) => ({
                    revisionKey: serverRevisionKey,
                    coverLetter:
                      prev?.revisionKey === serverRevisionKey
                        ? prev.coverLetter
                        : undefined,
                    summary: e.target.value,
                  }))
                }
                placeholder="Write or generate a 2–3 sentence summary tailored to this posting..."
                className="bg-background text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="tailored-cover-letter-draft">
                  Cover Letter Draft
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() =>
                    handleCopyText(
                      "cover-letter",
                      coverLetterValue,
                      "Cover letter draft",
                    )
                  }
                >
                  {copiedKey === "cover-letter" ? (
                    <Check className="size-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  Copy
                </Button>
              </div>
              <Textarea
                id="tailored-cover-letter-draft"
                rows={10}
                value={coverLetterValue}
                onChange={(e) =>
                  setDraftEdits((prev) => ({
                    revisionKey: serverRevisionKey,
                    summary:
                      prev?.revisionKey === serverRevisionKey
                        ? prev.summary
                        : undefined,
                    coverLetter: e.target.value,
                  }))
                }
                placeholder="Write or generate a role-specific cover letter draft..."
                className="bg-background text-sm leading-relaxed"
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-md border border-dashed bg-background p-4 text-center text-xs text-muted-foreground">
            <p>
              Click &ldquo;Generate Tailored Drafts&rdquo; to synthesize a role-specific
              summary and cover letter draft using your matched skills and bullets.
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => setManualEditorOpened(true)}
            >
              Or write drafts manually
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
