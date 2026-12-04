"use client";

import { useState } from "react";
import { Loader2, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import {
  createWatcherAction,
  updateWatcherAction,
} from "@/app/(workspace)/watchers/actions";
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
import { Switch } from "@/components/ui/switch";
import type { JobWatcherRecord, WatcherSourceType } from "@/db/schema/watchers";
import { parseKeywordInput } from "@/lib/validations/watchers.schema";
import type { JobWatcherSummary } from "@/server/services/watcher.service";

interface WatcherFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingWatcher: JobWatcherSummary | null;
  onSaved: (watcher: JobWatcherRecord, mode: "create" | "edit") => void;
}

interface WatcherFormState {
  name: string;
  sourceType: WatcherSourceType;
  feedUrl: string;
  includeKeywordsText: string;
  excludeKeywordsText: string;
  pollIntervalMinutes: string;
  isActive: boolean;
}

const SOURCE_TYPE_HINTS: Record<WatcherSourceType, string> = {
  RSS_ATOM:
    "Standard RSS 2.0 or Atom XML feeds (parsed strictly without external XML entity expansion).",
  JSON_FEED:
    "Supports JSON Feed v1, Greenhouse (boards-api.greenhouse.io/v1/boards/<company>/jobs), and Lever (api.lever.co/v0/postings/<company>).",
  CAREER_PAGE_HTML:
    "Extracts Schema.org JobPosting JSON-LD blocks and job posting links (/jobs/, /careers/, /positions/).",
};

const INTERVAL_PRESETS = [
  { value: "15", label: "Every 15 minutes" },
  { value: "60", label: "Every hour (60m)" },
  { value: "360", label: "Every 6 hours (360m)" },
  { value: "720", label: "Every 12 hours (720m)" },
  { value: "1440", label: "Daily (1440m)" },
] as const;

function buildInitialState(watcher: JobWatcherSummary | null): WatcherFormState {
  if (!watcher) {
    return {
      name: "",
      sourceType: "RSS_ATOM",
      feedUrl: "",
      includeKeywordsText: "",
      excludeKeywordsText: "",
      pollIntervalMinutes: "360",
      isActive: true,
    };
  }

  return {
    name: watcher.name,
    sourceType: watcher.sourceType,
    feedUrl: watcher.feedUrl,
    includeKeywordsText: watcher.includeKeywords.join(", "),
    excludeKeywordsText: watcher.excludeKeywords.join(", "),
    pollIntervalMinutes: String(watcher.pollIntervalMinutes),
    isActive: watcher.isActive,
  };
}

export function WatcherFormDialog({
  open,
  onOpenChange,
  editingWatcher,
  onSaved,
}: WatcherFormDialogProps) {
  const mode = editingWatcher ? "edit" : "create";
  const formResetKey = `${open ? "open" : "closed"}-${editingWatcher?.id ?? "new"}`;

  const [lastResetKey, setLastResetKey] = useState(formResetKey);
  const [form, setForm] = useState<WatcherFormState>(() =>
    buildInitialState(editingWatcher),
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  if (formResetKey !== lastResetKey) {
    setLastResetKey(formResetKey);
    setForm(buildInitialState(editingWatcher));
    setErrorMessage(null);
    setFieldErrors({});
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});

    const payload = {
      name: form.name,
      sourceType: form.sourceType,
      feedUrl: form.feedUrl,
      includeKeywords: parseKeywordInput(form.includeKeywordsText),
      excludeKeywords: parseKeywordInput(form.excludeKeywordsText),
      pollIntervalMinutes: Number(form.pollIntervalMinutes),
      isActive: form.isActive,
    };

    const result = editingWatcher
      ? await updateWatcherAction(editingWatcher.id, payload)
      : await createWatcherAction(payload);

    setSubmitting(false);

    if (!result.success) {
      setErrorMessage(result.error);
      if (result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
      }
      return;
    }

    toast.success(
      mode === "create"
        ? `Watcher "${result.data.name}" added.`
        : `Watcher "${result.data.name}" updated.`,
    );
    onSaved(result.data, mode);
    onOpenChange(false);
  }

  const presetValues = new Set<string>(INTERVAL_PRESETS.map((p) => p.value));

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Add Job Feed Watcher" : "Edit Watcher"}
          </DialogTitle>
          <DialogDescription>
            Monitor RSS/Atom feeds, public Greenhouse/Lever JSON endpoints, or HTML career pages.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {errorMessage}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="watcher-name">Watcher Name</Label>
              <Input
                id="watcher-name"
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="e.g. Stripe Engineering (Greenhouse)"
                required
                disabled={submitting}
              />
              {fieldErrors.name?.[0] ? (
                <p className="text-xs text-destructive">{fieldErrors.name[0]}</p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="watcher-source-type">Source Format</Label>
              <Select
                value={form.sourceType}
                onValueChange={(value) =>
                  setForm((prev) => ({
                    ...prev,
                    sourceType: value as WatcherSourceType,
                  }))
                }
                disabled={submitting}
              >
                <SelectTrigger id="watcher-source-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="RSS_ATOM">RSS / Atom XML Feed</SelectItem>
                  <SelectItem value="JSON_FEED">
                    JSON Feed / Greenhouse / Lever API
                  </SelectItem>
                  <SelectItem value="CAREER_PAGE_HTML">
                    Career Page HTML (JSON-LD / Links)
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {SOURCE_TYPE_HINTS[form.sourceType]}
              </p>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="watcher-feed-url">Feed or Career Page URL</Label>
              <Input
                id="watcher-feed-url"
                type="url"
                value={form.feedUrl}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, feedUrl: e.target.value }))
                }
                placeholder="https://boards-api.greenhouse.io/v1/boards/stripe/jobs"
                required
                disabled={submitting}
              />
              {fieldErrors.feedUrl?.[0] ? (
                <p className="text-xs text-destructive">
                  {fieldErrors.feedUrl[0]}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="watcher-include-kw">
                Include Keywords{" "}
                <span className="font-normal text-muted-foreground">
                  (optional, comma-separated)
                </span>
              </Label>
              <Input
                id="watcher-include-kw"
                value={form.includeKeywordsText}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    includeKeywordsText: e.target.value,
                  }))
                }
                placeholder="TypeScript, Next.js, Backend, Remote"
                disabled={submitting}
              />
              <p className="text-[11px] text-muted-foreground">
                When specified, at least one keyword must match the job title or summary.
              </p>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="watcher-exclude-kw">
                Exclude Title Keywords{" "}
                <span className="font-normal text-muted-foreground">
                  (optional, comma-separated)
                </span>
              </Label>
              <Input
                id="watcher-exclude-kw"
                value={form.excludeKeywordsText}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    excludeKeywordsText: e.target.value,
                  }))
                }
                placeholder="Intern, Manager, Director"
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="watcher-interval-preset">Poll Schedule</Label>
              <Select
                value={
                  presetValues.has(form.pollIntervalMinutes)
                    ? form.pollIntervalMinutes
                    : "custom"
                }
                onValueChange={(value) => {
                  if (value !== "custom") {
                    setForm((prev) => ({ ...prev, pollIntervalMinutes: value }));
                  }
                }}
                disabled={submitting}
              >
                <SelectTrigger id="watcher-interval-preset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTERVAL_PRESETS.map((preset) => (
                    <SelectItem key={preset.value} value={preset.value}>
                      {preset.label}
                    </SelectItem>
                  ))}
                  {!presetValues.has(form.pollIntervalMinutes) ? (
                    <SelectItem value="custom">
                      Custom ({form.pollIntervalMinutes}m)
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="watcher-interval-mins">Interval (Minutes)</Label>
              <Input
                id="watcher-interval-mins"
                type="number"
                min={15}
                max={10080}
                value={form.pollIntervalMinutes}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    pollIntervalMinutes: e.target.value,
                  }))
                }
                required
                disabled={submitting}
              />
              {fieldErrors.pollIntervalMinutes?.[0] ? (
                <p className="text-xs text-destructive">
                  {fieldErrors.pollIntervalMinutes[0]}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2.5">
            <div>
              <Label htmlFor="watcher-active" className="text-sm font-medium">
                Active Polling
              </Label>
              <p className="text-xs text-muted-foreground">
                Included in scheduled background polls when enabled.
              </p>
            </div>
            <Switch
              id="watcher-active"
              checked={form.isActive}
              onCheckedChange={(checked) =>
                setForm((prev) => ({ ...prev, isActive: checked }))
              }
              disabled={submitting}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : mode === "create" ? (
                <Plus className="size-4" />
              ) : (
                <Save className="size-4" />
              )}
              {mode === "create" ? "Create Watcher" : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
