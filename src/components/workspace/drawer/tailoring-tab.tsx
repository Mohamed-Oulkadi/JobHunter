"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  analyzeApplicationFitAction,
  generateTailoringDraftsAction,
} from "@/app/(workspace)/actions";
import { HighlightedText } from "@/components/matching/highlighted-text";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  ApplicationFitReport,
  TailoringDraftPackage,
} from "@/server/services";
import type { DraftsResult } from "@/server/tailoring";

interface TailoringTabProps {
  applicationId: string;
  fitReport: ApplicationFitReport | null;
  drafts: DraftsResult | null;
  onFitReportUpdated: (report: ApplicationFitReport) => void;
  onDraftsGenerated: (pkg: TailoringDraftPackage) => void;
}

function getScoreBadgeClass(score: number): string {
  if (score >= 75) {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
  }
  if (score >= 45) {
    return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
  }
  return "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300";
}

function getBarColorClass(score: number): string {
  if (score >= 75) return "bg-emerald-500";
  if (score >= 45) return "bg-amber-500";
  return "bg-slate-400";
}

export function TailoringTab({
  applicationId,
  fitReport,
  drafts,
  onFitReportUpdated,
  onDraftsGenerated,
}: TailoringTabProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [editedSummary, setEditedSummary] = useState<string | null>(null);
  const [editedCoverLetter, setEditedCoverLetter] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const summaryValue = editedSummary ?? drafts?.tailoredSummary ?? "";
  const coverLetterValue = editedCoverLetter ?? drafts?.coverLetterDraft ?? "";

  async function handleReanalyze() {
    setAnalyzing(true);
    try {
      const result = await analyzeApplicationFitAction(applicationId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onFitReportUpdated(result.data);
      toast.success("Skill match refreshed");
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
      setEditedSummary(null);
      setEditedCoverLetter(null);
      onDraftsGenerated(result.data);
      toast.success("Tailored summary and cover letter drafted");
    } finally {
      setGenerating(false);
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

  if (!fitReport) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
        <p className="text-sm text-muted-foreground">
          Fit analysis is not loaded yet for this application.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleReanalyze}
          disabled={analyzing}
        >
          {analyzing ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RefreshCw className="size-4" />
          )}
          Run Fit Analysis
        </Button>
      </div>
    );
  }

  const { fit, recommendedBulletDetails } = fitReport;

  return (
    <div className="space-y-6">
      {/* Context warnings */}
      {!fitReport.hasJobDescription || !fitReport.hasProfileContent ? (
        <div className="space-y-2">
          {!fitReport.hasJobDescription ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <p>
                No job description snapshot saved yet. Add the posting text in{" "}
                <span className="font-medium">Overview &amp; Job Snapshot</span>{" "}
                to extract required technologies and score your fit.
              </p>
            </div>
          ) : null}

          {!fitReport.hasProfileContent ? (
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
              className={getScoreBadgeClass(fit.matchScore)}
            >
              {fit.matchScore}% Match
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground">
              Engine: {fitReport.providerName}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleReanalyze}
              disabled={analyzing}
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
            className={`h-full transition-all ${getBarColorClass(fit.matchScore)}`}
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
            <p className="text-xs font-medium text-foreground">
              Missing / Gap Keywords ({fit.missingSkills.length})
            </p>
            {fit.missingSkills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {fit.missingSkills.map((skill) => (
                  <Badge
                    key={skill}
                    variant="outline"
                    className="border-dashed text-muted-foreground"
                  >
                    {skill}
                  </Badge>
                ))}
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
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <FileText className="size-4" />
              Tailored Summary &amp; Cover Letter Draft
            </h3>
            <p className="text-xs text-muted-foreground">
              Grounded strictly in your saved career profile and verified match keywords.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={handleGenerateDrafts}
            disabled={generating}
          >
            {generating ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            {drafts ? "Regenerate Drafts" : "Generate Tailored Drafts"}
          </Button>
        </div>

        {drafts ? (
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
                onChange={(e) => setEditedSummary(e.target.value)}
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
                onChange={(e) => setEditedCoverLetter(e.target.value)}
                className="bg-background text-sm leading-relaxed"
              />
            </div>
          </div>
        ) : (
          <p className="rounded-md border border-dashed bg-background p-4 text-center text-xs text-muted-foreground">
            Click &ldquo;Generate Tailored Drafts&rdquo; to synthesize a role-specific
            summary and cover letter draft using your matched skills and bullets.
          </p>
        )}
      </section>
    </div>
  );
}
