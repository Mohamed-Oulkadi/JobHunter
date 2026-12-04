"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Eye, Loader2, Pencil, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { updateApplicationAction } from "@/app/(workspace)/actions";
import { HighlightedText } from "@/components/matching/highlighted-text";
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
import { Textarea } from "@/components/ui/textarea";
import {
  WORK_MODES,
  type ApplicationStatus,
  type JobApplication,
  type WorkMode,
} from "@/db/schema";
import { updateApplicationSchema } from "@/lib/validations/application";
import {
  ALL_PIPELINE_STATUSES,
  STATUS_META,
  WORK_MODE_META,
} from "@/lib/workspace/constants";

interface OverviewTabProps {
  application: JobApplication;
  matchedKeywords?: string[];
  onApplicationUpdated: (updated: JobApplication) => void;
}

function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
}

export function OverviewTab({
  application,
  matchedKeywords = [],
  onApplicationUpdated,
}: OverviewTabProps) {
  const router = useRouter();

  const [companyName, setCompanyName] = useState(application.companyName);
  const [roleTitle, setRoleTitle] = useState(application.roleTitle);
  const [status, setStatus] = useState<ApplicationStatus>(application.status);
  const [workMode, setWorkMode] = useState<WorkMode>(application.workMode);
  const [location, setLocation] = useState(application.location ?? "");
  const [salaryMin, setSalaryMin] = useState(
    application.salaryMin != null ? String(application.salaryMin) : "",
  );
  const [salaryMax, setSalaryMax] = useState(
    application.salaryMax != null ? String(application.salaryMax) : "",
  );
  const [currency, setCurrency] = useState(application.currency);
  const [jobUrl, setJobUrl] = useState(application.jobUrl ?? "");
  const [priorityRating, setPriorityRating] = useState(
    application.priorityRating,
  );
  const [appliedDate, setAppliedDate] = useState(application.appliedDate ?? "");
  const [nextFollowUpDate, setNextFollowUpDate] = useState(
    application.nextFollowUpDate ?? "",
  );
  const [jobDescriptionSnapshot, setJobDescriptionSnapshot] = useState(
    application.jobDescriptionSnapshot ?? "",
  );

  const [snapshotMode, setSnapshotMode] = useState<"view" | "edit">(
    application.jobDescriptionSnapshot ? "view" : "edit",
  );
  const [highlightMatches, setHighlightMatches] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsedSalaryMin =
      salaryMin.trim() === "" ? null : Number(salaryMin.trim());
    const parsedSalaryMax =
      salaryMax.trim() === "" ? null : Number(salaryMax.trim());

    if (
      (parsedSalaryMin !== null && Number.isNaN(parsedSalaryMin)) ||
      (parsedSalaryMax !== null && Number.isNaN(parsedSalaryMax))
    ) {
      setFieldErrors({
        salaryMax: ["Salary values must be whole numbers."],
      });
      return;
    }

    const payload = {
      companyName: companyName.trim(),
      roleTitle: roleTitle.trim(),
      status,
      workMode,
      location: location.trim() === "" ? null : location.trim(),
      salaryMin: parsedSalaryMin,
      salaryMax: parsedSalaryMax,
      currency: currency.trim() || "USD",
      jobUrl: jobUrl.trim() === "" ? null : jobUrl.trim(),
      priorityRating,
      appliedDate: appliedDate.trim() === "" ? null : appliedDate.trim(),
      nextFollowUpDate:
        nextFollowUpDate.trim() === "" ? null : nextFollowUpDate.trim(),
      jobDescriptionSnapshot:
        jobDescriptionSnapshot.trim() === "" ? null : jobDescriptionSnapshot,
    };

    const clientCheck = updateApplicationSchema.safeParse(payload);
    if (!clientCheck.success) {
      const nextErrors: Record<string, string[]> = {};
      for (const issue of clientCheck.error.issues) {
        const key = issue.path.length > 0 ? String(issue.path[0]) : "_form";
        if (!nextErrors[key]) nextErrors[key] = [];
        nextErrors[key].push(issue.message);
      }
      setFieldErrors(nextErrors);
      setFormError(
        clientCheck.error.issues[0]?.message ?? "Please check highlighted fields.",
      );
      return;
    }

    const previousStatus = application.status;
    setSubmitting(true);
    try {
      const result = await updateApplicationAction(application.id, clientCheck.data);
      if (!result.success) {
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        setFormError(result.error);
        toast.error(result.error);
        return;
      }

      onApplicationUpdated(result.data);
      setSnapshotMode(result.data.jobDescriptionSnapshot ? "view" : "edit");
      router.refresh();
      if (previousStatus === "SAVED" && result.data.status === "APPLIED") {
        toast.success("Moved to Applied — applied date logged");
      } else {
        toast.success("Application details saved");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const trimmedJobUrl = jobUrl.trim();
  const canOpenUrl = isSafeHttpUrl(trimmedJobUrl);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {formError ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {formError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="overview-company">
            Company Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="overview-company"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            required
          />
          {fieldErrors.companyName?.[0] ? (
            <p className="text-xs text-destructive">{fieldErrors.companyName[0]}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="overview-role">
            Role Title <span className="text-destructive">*</span>
          </Label>
          <Input
            id="overview-role"
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            required
          />
          {fieldErrors.roleTitle?.[0] ? (
            <p className="text-xs text-destructive">{fieldErrors.roleTitle[0]}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="overview-status">Stage</Label>
          <Select
            value={status}
            onValueChange={(value) => setStatus(value as ApplicationStatus)}
          >
            <SelectTrigger id="overview-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ALL_PIPELINE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_META[s].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="overview-work-mode">Work Mode</Label>
          <Select
            value={workMode}
            onValueChange={(value) => setWorkMode(value as WorkMode)}
          >
            <SelectTrigger id="overview-work-mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WORK_MODES.map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {WORK_MODE_META[mode].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="overview-location">Location</Label>
          <Input
            id="overview-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. San Francisco, CA"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="overview-priority">Priority Rating (1–5)</Label>
          <Select
            value={String(priorityRating)}
            onValueChange={(value) => setPriorityRating(Number(value))}
          >
            <SelectTrigger id="overview-priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="5">5 – Top Choice</SelectItem>
              <SelectItem value="4">4 – High</SelectItem>
              <SelectItem value="3">3 – Medium</SelectItem>
              <SelectItem value="2">2 – Low</SelectItem>
              <SelectItem value="1">1 – Long Shot</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="overview-applied-date">Applied Date</Label>
          <Input
            id="overview-applied-date"
            type="date"
            value={appliedDate}
            onChange={(e) => setAppliedDate(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="overview-followup-date">Next Follow-Up Date</Label>
          <Input
            id="overview-followup-date"
            type="date"
            value={nextFollowUpDate}
            onChange={(e) => setNextFollowUpDate(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <div className="space-y-1.5">
            <Label htmlFor="overview-salary-min">Salary Min</Label>
            <Input
              id="overview-salary-min"
              type="number"
              min={0}
              step={1000}
              value={salaryMin}
              onChange={(e) => setSalaryMin(e.target.value)}
              placeholder="150000"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="overview-salary-max">Salary Max</Label>
            <Input
              id="overview-salary-max"
              type="number"
              min={0}
              step={1000}
              value={salaryMax}
              onChange={(e) => setSalaryMax(e.target.value)}
              placeholder="190000"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="overview-currency">Currency</Label>
            <Input
              id="overview-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              maxLength={10}
              placeholder="USD"
            />
          </div>
          {fieldErrors.salaryMax?.[0] ? (
            <p className="col-span-3 text-xs text-destructive">
              {fieldErrors.salaryMax[0]}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="overview-job-url">Job Posting URL</Label>
          <div className="flex items-center gap-2">
            <Input
              id="overview-job-url"
              type="url"
              value={jobUrl}
              onChange={(e) => setJobUrl(e.target.value)}
              placeholder="https://company.com/careers/role"
            />
            {canOpenUrl ? (
              <a
                href={trimmedJobUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open job URL in new tab"
                className={buttonVariants({ variant: "outline", size: "icon" })}
              >
                <ExternalLink className="size-4" />
              </a>
            ) : null}
          </div>
          {fieldErrors.jobUrl?.[0] ? (
            <p className="text-xs text-destructive">{fieldErrors.jobUrl[0]}</p>
          ) : null}
        </div>
      </div>

      <section className="space-y-2.5 rounded-lg border bg-muted/20 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-medium">Job Description Snapshot</h3>
            <p className="text-xs text-muted-foreground">
              Archived posting text stays preserved even if the external listing goes offline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {snapshotMode === "view" &&
            jobDescriptionSnapshot.trim() &&
            matchedKeywords.length > 0 ? (
              <button
                type="button"
                aria-pressed={highlightMatches}
                onClick={() => setHighlightMatches((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  highlightMatches
                    ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                    : "bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                <Sparkles className="size-3" />
                Matched ({matchedKeywords.length})
              </button>
            ) : null}

            <div
              role="group"
              aria-label="Snapshot mode"
              className="inline-flex rounded-md border bg-background p-0.5"
            >
              <button
                type="button"
                aria-pressed={snapshotMode === "view"}
                onClick={() => setSnapshotMode("view")}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  snapshotMode === "view"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Eye className="size-3.5" />
                View
              </button>
              <button
                type="button"
                aria-pressed={snapshotMode === "edit"}
                onClick={() => setSnapshotMode("edit")}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  snapshotMode === "edit"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Pencil className="size-3.5" />
                Edit
              </button>
            </div>
          </div>
        </div>

        {snapshotMode === "view" ? (
          <div className="max-h-72 overflow-y-auto rounded-md border bg-background p-3 text-sm leading-relaxed">
            {jobDescriptionSnapshot.trim() ? (
              <p className="whitespace-pre-wrap text-foreground">
                <HighlightedText
                  text={jobDescriptionSnapshot}
                  terms={highlightMatches ? matchedKeywords : []}
                />
              </p>
            ) : (
              <p className="italic text-muted-foreground">
                No job description saved yet. Switch to Edit to paste the posting.
              </p>
            )}
          </div>
        ) : (
          <Textarea
            aria-label="Job Description Snapshot"
            rows={9}
            value={jobDescriptionSnapshot}
            onChange={(e) => setJobDescriptionSnapshot(e.target.value)}
            placeholder="Paste full job description, requirements, and compensation notes..."
            className="min-h-[180px] resize-y bg-background"
          />
        )}
      </section>

      <div className="flex justify-end border-t pt-4">
        <Button type="submit" disabled={submitting}>
          {submitting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          Save Overview
        </Button>
      </div>
    </form>
  );
}
