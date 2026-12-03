"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  Loader2,
  Sparkles,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import type {
  ApplicationStatus,
  JobApplication,
  WorkMode,
} from "@/db/schema";
import type { ParseJobUrlResult } from "@/server/services/job-parser.service";
import {
  createApplicationSchema,
  type CreateApplicationInput,
} from "@/lib/validations/application";
import {
  ALL_PIPELINE_STATUSES,
  STATUS_META,
  WORK_MODE_META,
} from "@/lib/workspace/constants";
import { cn } from "@/lib/utils";
import { createApplicationAction } from "@/app/(workspace)/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

interface CreateApplicationDialogProps {
  open: boolean;
  defaultStatus: ApplicationStatus;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: JobApplication) => void;
}

interface FormValues {
  companyName: string;
  roleTitle: string;
  status: ApplicationStatus;
  workMode: WorkMode;
  location: string;
  salaryMin: string;
  salaryMax: string;
  currency: string;
  jobUrl: string;
  priorityRating: number;
  nextFollowUpDate: string;
  jobDescriptionSnapshot: string;
}

function getInitialValues(defaultStatus: ApplicationStatus): FormValues {
  return {
    companyName: "",
    roleTitle: "",
    status: defaultStatus,
    workMode: "HYBRID",
    location: "",
    salaryMin: "",
    salaryMax: "",
    currency: "USD",
    jobUrl: "",
    priorityRating: 3,
    nextFollowUpDate: "",
    jobDescriptionSnapshot: "",
  };
}

function CreateApplicationForm({
  defaultStatus,
  onCancel,
  onCreated,
}: {
  defaultStatus: ApplicationStatus;
  onCancel: () => void;
  onCreated: (created: JobApplication) => void;
}) {
  const [values, setValues] = useState<FormValues>(() =>
    getInitialValues(defaultStatus),
  );
  const [importUrl, setImportUrl] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [importBanner, setImportBanner] = useState<{
    kind: "success" | "warning" | "error";
    message: string;
    duplicateId?: string;
    showBookmarkletHint?: boolean;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleAutoFill() {
    const targetUrl = importUrl.trim();
    if (!targetUrl) {
      setImportBanner({
        kind: "error",
        message: "Paste a public job posting URL first.",
      });
      return;
    }

    setIsImporting(true);
    setImportBanner(null);

    try {
      const response = await fetch("/api/ingest/parse-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });

      const payload = (await response.json().catch(() => ({}))) as
        | ParseJobUrlResult
        | { error?: string; code?: string };

      if (!response.ok) {
        const errPayload = payload as { error?: string; code?: string };
        setImportBanner({
          kind: "error",
          message:
            errPayload.error ??
            "Unable to extract details from this job posting URL.",
          showBookmarkletHint: errPayload.code === "SCRAPE_BLOCKED",
        });
        return;
      }

      const { extracted, duplicateApplication } = payload as ParseJobUrlResult;

      setValues((prev) => ({
        ...prev,
        jobUrl: extracted.sourceUrl || targetUrl,
        companyName: extracted.companyName ?? prev.companyName,
        roleTitle: extracted.roleTitle ?? prev.roleTitle,
        location: extracted.location ?? prev.location,
        workMode: extracted.workMode ?? prev.workMode,
        salaryMin:
          extracted.salaryMin !== null
            ? String(extracted.salaryMin)
            : prev.salaryMin,
        salaryMax:
          extracted.salaryMax !== null
            ? String(extracted.salaryMax)
            : prev.salaryMax,
        currency: extracted.currency ?? prev.currency,
        jobDescriptionSnapshot:
          extracted.description ?? prev.jobDescriptionSnapshot,
      }));

      setFieldErrors((prev) => {
        const next = { ...prev };
        if (extracted.sourceUrl) delete next.jobUrl;
        if (extracted.companyName) delete next.companyName;
        if (extracted.roleTitle) delete next.roleTitle;
        if (extracted.location) delete next.location;
        if (extracted.description) delete next.jobDescriptionSnapshot;
        return next;
      });

      if (duplicateApplication) {
        setImportBanner({
          kind: "warning",
          message: `You already track "${duplicateApplication.companyName} — ${duplicateApplication.roleTitle}" (${STATUS_META[duplicateApplication.status].label}).`,
          duplicateId: duplicateApplication.id,
        });
        return;
      }

      setImportBanner({
        kind: "success",
        message:
          extracted.extractionSource === "json-ld"
            ? "Auto-filled structured job details. Review and save below."
            : "Imported metadata from the posting. Review and complete any missing fields.",
      });
      toast.success("Job posting details imported.");
    } catch {
      setImportBanner({
        kind: "error",
        message: "Network error while parsing job URL. Please try again.",
      });
    } finally {
      setIsImporting(false);
    }
  }

  function parseOptionalInt(raw: string): number | null | undefined {
    const trimmed = raw.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }

  function clearFieldError(field: string) {
    if (!fieldErrors[field]) return;
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const payload: CreateApplicationInput = {
      companyName: values.companyName,
      roleTitle: values.roleTitle,
      status: values.status,
      workMode: values.workMode,
      location: values.location.trim() === "" ? null : values.location.trim(),
      salaryMin: parseOptionalInt(values.salaryMin),
      salaryMax: parseOptionalInt(values.salaryMax),
      currency: values.currency.trim() || "USD",
      jobUrl: values.jobUrl.trim() === "" ? null : values.jobUrl.trim(),
      priorityRating: values.priorityRating,
      nextFollowUpDate:
        values.nextFollowUpDate.trim() === ""
          ? null
          : values.nextFollowUpDate.trim(),
      jobDescriptionSnapshot:
        values.jobDescriptionSnapshot.trim() === ""
          ? null
          : values.jobDescriptionSnapshot,
    };

    const parsed = createApplicationSchema.safeParse(payload);
    if (!parsed.success) {
      const errors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.length > 0 ? String(issue.path[0]) : "_form";
        if (!errors[key]) errors[key] = [];
        errors[key].push(issue.message);
      }
      setFieldErrors(errors);
      setFormError(parsed.error.issues[0]?.message ?? "Please fix form errors.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await createApplicationAction(payload);
      if (!result.success) {
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        setFormError(result.error);
        toast.error(result.error);
        return;
      }

      toast.success(
        `Added ${result.data.companyName} — ${result.data.roleTitle}`,
      );
      onCreated(result.data);
    } catch {
      const fallback = "Unable to save application. Please try again.";
      setFormError(fallback);
      toast.error(fallback);
    } finally {
      setIsSubmitting(false);
    }
  }

  function renderError(field: string) {
    const msg = fieldErrors[field]?.[0];
    if (!msg) return null;
    return <p className="text-xs text-destructive">{msg}</p>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor="importJobUrl"
            className="flex items-center gap-1.5 text-xs font-semibold"
          >
            <Globe className="size-3.5 text-muted-foreground" />
            Import from Job URL
          </Label>
          <span className="text-[11px] text-muted-foreground">
            Auto-fills role, company &amp; description
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Input
            id="importJobUrl"
            name="importJobUrl"
            type="url"
            placeholder="https://boards.greenhouse.io/company/jobs/12345"
            value={importUrl}
            onChange={(e) => {
              setImportUrl(e.target.value);
              if (importBanner) setImportBanner(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleAutoFill();
              }
            }}
            disabled={isImporting || isSubmitting}
            className="bg-background"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => void handleAutoFill()}
            disabled={isImporting || isSubmitting}
            className="shrink-0"
          >
            {isImporting ? (
              <>
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                Importing...
              </>
            ) : (
              <>
                <Sparkles className="mr-1.5 size-3.5" />
                Auto-Fill
              </>
            )}
          </Button>
        </div>

        {importBanner ? (
          <div
            role="status"
            className={cn(
              "flex flex-col gap-1 rounded-md border px-3 py-2 text-xs",
              importBanner.kind === "success" &&
                "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200",
              importBanner.kind === "warning" &&
                "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
              importBanner.kind === "error" &&
                "border-destructive/30 bg-destructive/10 text-destructive",
            )}
          >
            <div className="flex items-start gap-2">
              {importBanner.kind === "success" ? (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              )}
              <span>{importBanner.message}</span>
            </div>
            {importBanner.duplicateId ? (
              <Link
                href={`/?appId=${importBanner.duplicateId}`}
                onClick={onCancel}
                className="ml-5 font-medium underline underline-offset-2"
              >
                View existing application →
              </Link>
            ) : null}
            {importBanner.showBookmarkletHint ? (
              <Link
                href="/settings"
                onClick={onCancel}
                className="ml-5 font-medium underline underline-offset-2"
              >
                Use the One-Click Bookmarklet from Integrations →
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {formError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="space-y-3 md:col-span-7">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="companyName">
                Company Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="companyName"
                name="companyName"
                placeholder="e.g. Stripe"
                value={values.companyName}
                onChange={(e) => {
                  clearFieldError("companyName");
                  setValues((prev) => ({ ...prev, companyName: e.target.value }));
                }}
                aria-invalid={Boolean(fieldErrors.companyName)}
              />
              {renderError("companyName")}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="roleTitle">
                Role Title <span className="text-destructive">*</span>
              </Label>
              <Input
                id="roleTitle"
                name="roleTitle"
                placeholder="e.g. Senior Full-Stack Engineer"
                value={values.roleTitle}
                onChange={(e) => {
                  clearFieldError("roleTitle");
                  setValues((prev) => ({ ...prev, roleTitle: e.target.value }));
                }}
                aria-invalid={Boolean(fieldErrors.roleTitle)}
              />
              {renderError("roleTitle")}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="status">Status</Label>
              <Select
                name="status"
                value={values.status}
                onValueChange={(val) =>
                  setValues((prev) => ({
                    ...prev,
                    status: val as ApplicationStatus,
                  }))
                }
              >
                <SelectTrigger id="status" aria-label="Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALL_PIPELINE_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {STATUS_META[status].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {renderError("status")}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="workMode">Work Mode</Label>
              <Select
                name="workMode"
                value={values.workMode}
                onValueChange={(val) =>
                  setValues((prev) => ({
                    ...prev,
                    workMode: val as WorkMode,
                  }))
                }
              >
                <SelectTrigger id="workMode" aria-label="Work Mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["REMOTE", "HYBRID", "ONSITE"] as const).map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {WORK_MODE_META[mode].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {renderError("workMode")}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="location">Location</Label>
              <Input
                id="location"
                name="location"
                placeholder="e.g. San Francisco, CA"
                value={values.location}
                onChange={(e) => {
                  clearFieldError("location");
                  setValues((prev) => ({ ...prev, location: e.target.value }));
                }}
              />
              {renderError("location")}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nextFollowUpDate">Next Follow-Up Date</Label>
              <Input
                id="nextFollowUpDate"
                name="nextFollowUpDate"
                type="date"
                value={values.nextFollowUpDate}
                onChange={(e) => {
                  clearFieldError("nextFollowUpDate");
                  setValues((prev) => ({
                    ...prev,
                    nextFollowUpDate: e.target.value,
                  }));
                }}
              />
              {renderError("nextFollowUpDate")}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="salaryMin">Salary Min</Label>
              <Input
                id="salaryMin"
                name="salaryMin"
                type="number"
                min={0}
                step={1000}
                placeholder="160000"
                value={values.salaryMin}
                onChange={(e) => {
                  clearFieldError("salaryMin");
                  clearFieldError("salaryMax");
                  setValues((prev) => ({ ...prev, salaryMin: e.target.value }));
                }}
              />
              {renderError("salaryMin")}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="salaryMax">Salary Max</Label>
              <Input
                id="salaryMax"
                name="salaryMax"
                type="number"
                min={0}
                step={1000}
                placeholder="210000"
                value={values.salaryMax}
                onChange={(e) => {
                  clearFieldError("salaryMax");
                  setValues((prev) => ({ ...prev, salaryMax: e.target.value }));
                }}
              />
              {renderError("salaryMax")}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="currency">Currency</Label>
              <Input
                id="currency"
                name="currency"
                maxLength={10}
                placeholder="USD"
                value={values.currency}
                onChange={(e) => {
                  clearFieldError("currency");
                  setValues((prev) => ({
                    ...prev,
                    currency: e.target.value.toUpperCase(),
                  }));
                }}
              />
              {renderError("currency")}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="jobUrl">Job URL</Label>
              <Input
                id="jobUrl"
                name="jobUrl"
                type="url"
                placeholder="https://company.com/careers/role"
                value={values.jobUrl}
                onChange={(e) => {
                  clearFieldError("jobUrl");
                  setValues((prev) => ({ ...prev, jobUrl: e.target.value }));
                }}
                aria-invalid={Boolean(fieldErrors.jobUrl)}
              />
              {renderError("jobUrl")}
            </div>

            <div className="space-y-1.5">
              <Label>Priority Rating</Label>
              <div
                role="radiogroup"
                aria-label="Priority Rating"
                className="flex h-9 items-center gap-1 rounded-md border border-input px-2.5"
              >
                {[1, 2, 3, 4, 5].map((rating) => {
                  const active = rating <= values.priorityRating;
                  return (
                    <button
                      key={rating}
                      type="button"
                      role="radio"
                      aria-checked={values.priorityRating === rating}
                      aria-label={`${rating} star${rating > 1 ? "s" : ""}`}
                      onClick={() =>
                        setValues((prev) => ({ ...prev, priorityRating: rating }))
                      }
                      className="rounded-sm p-1 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Star
                        className={cn(
                          "size-4",
                          active
                            ? "fill-amber-400 text-amber-500"
                            : "text-muted-foreground/40",
                        )}
                      />
                    </button>
                  );
                })}
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                  {values.priorityRating}/5
                </span>
              </div>
              {renderError("priorityRating")}
            </div>
          </div>
        </div>

        <div className="flex flex-col space-y-1.5 md:col-span-5">
          <Label htmlFor="jobDescriptionSnapshot">
            Job Description Snapshot
          </Label>
          <Textarea
            id="jobDescriptionSnapshot"
            name="jobDescriptionSnapshot"
            placeholder="Paste the job posting text here so requirements stay preserved even if the link expires..."
            value={values.jobDescriptionSnapshot}
            onChange={(e) => {
              clearFieldError("jobDescriptionSnapshot");
              setValues((prev) => ({
                ...prev,
                jobDescriptionSnapshot: e.target.value,
              }));
            }}
            className="min-h-[220px] flex-1 resize-none"
          />
          {renderError("jobDescriptionSnapshot")}
        </div>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save Application"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CreateApplicationDialog({
  open,
  defaultStatus,
  onOpenChange,
  onCreated,
}: CreateApplicationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Job Application</DialogTitle>
          <DialogDescription>
            Capture a target role, compensation range, and full job description snapshot.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <CreateApplicationForm
            key={defaultStatus}
            defaultStatus={defaultStatus}
            onCancel={() => onOpenChange(false)}
            onCreated={(created) => {
              onCreated(created);
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
