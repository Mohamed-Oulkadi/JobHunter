"use client";

import { useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  FileCode2,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  createOutreachTemplateAction,
  deleteOutreachTemplateAction,
  updateOutreachTemplateAction,
} from "@/app/(workspace)/contacts/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import {
  OUTREACH_TEMPLATE_CATEGORIES,
  type OutreachTemplateCategory,
  type OutreachTemplateRecord,
} from "@/db/schema/contacts";
import { OUTREACH_CATEGORY_META } from "@/lib/contacts/constants";
import {
  OUTREACH_VARIABLE_CHIPS,
  renderOutreachTemplate,
  type OutreachVariables,
} from "@/lib/templates/render-outreach";

interface OutreachTemplatesManagerProps {
  templates: OutreachTemplateRecord[];
  previewUserContext: Pick<
    OutreachVariables,
    "myName" | "myHeadline" | "linkedinUrl"
  >;
  onTemplateCreated: (template: OutreachTemplateRecord) => void;
  onTemplateUpdated: (template: OutreachTemplateRecord) => void;
  onTemplateDeleted: (templateId: string) => void;
}

function TemplateEditorBody({
  template,
  previewUserContext,
  onCancel,
  onSaved,
}: {
  template: OutreachTemplateRecord | null;
  previewUserContext: Pick<
    OutreachVariables,
    "myName" | "myHeadline" | "linkedinUrl"
  >;
  onCancel: () => void;
  onSaved: (saved: OutreachTemplateRecord, mode: "create" | "edit") => void;
}) {
  const isEditing = template !== null;
  const [name, setName] = useState(template?.name ?? "");
  const [category, setCategory] = useState<OutreachTemplateCategory>(
    template?.category ?? "RECRUITER_OUTREACH",
  );
  const [subjectTemplate, setSubjectTemplate] = useState(
    template?.subjectTemplate ?? "",
  );
  const [bodyTemplate, setBodyTemplate] = useState(
    template?.bodyTemplate ?? "",
  );
  const [focusedField, setFocusedField] = useState<"subject" | "body">("body");
  const [submitting, setSubmitting] = useState(false);

  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const sampleVariables: OutreachVariables = useMemo(
    () => ({
      contactFirstName: "Elena",
      contactFullName: "Elena Rostova",
      companyName: "Vercel",
      roleTitle: "Senior Full-Stack Engineer",
      myName: previewUserContext.myName || "Demo Candidate",
      myHeadline:
        previewUserContext.myHeadline || "Senior Software Engineer",
      linkedinUrl:
        previewUserContext.linkedinUrl ||
        "https://linkedin.com/in/your-profile",
    }),
    [previewUserContext],
  );

  const renderedSubjectPreview = useMemo(
    () =>
      subjectTemplate.trim()
        ? renderOutreachTemplate(subjectTemplate, sampleVariables)
        : "",
    [sampleVariables, subjectTemplate],
  );

  const renderedBodyPreview = useMemo(
    () => renderOutreachTemplate(bodyTemplate, sampleVariables),
    [bodyTemplate, sampleVariables],
  );

  function insertVariablePlaceholder(placeholder: string) {
    if (focusedField === "subject" && subjectInputRef.current) {
      const el = subjectInputRef.current;
      const start = el.selectionStart ?? subjectTemplate.length;
      const end = el.selectionEnd ?? subjectTemplate.length;
      const next =
        subjectTemplate.slice(0, start) +
        placeholder +
        subjectTemplate.slice(end);
      setSubjectTemplate(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(
          start + placeholder.length,
          start + placeholder.length,
        );
      });
      return;
    }

    const el = bodyTextareaRef.current;
    const start = el?.selectionStart ?? bodyTemplate.length;
    const end = el?.selectionEnd ?? bodyTemplate.length;
    const next =
      bodyTemplate.slice(0, start) + placeholder + bodyTemplate.slice(end);
    setBodyTemplate(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(
        start + placeholder.length,
        start + placeholder.length,
      );
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedBody = bodyTemplate.trim();

    if (!trimmedName || !trimmedBody) {
      toast.error("Template name and message body are required.");
      return;
    }

    const payload = {
      name: trimmedName,
      category,
      subjectTemplate:
        subjectTemplate.trim() === "" ? null : subjectTemplate.trim(),
      bodyTemplate: trimmedBody,
    };

    setSubmitting(true);
    try {
      const result = isEditing
        ? await updateOutreachTemplateAction(template.id, payload)
        : await createOutreachTemplateAction(payload);

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success(
        isEditing
          ? `Updated "${result.data.name}"`
          : `Created template "${result.data.name}"`,
      );
      onSaved(result.data, isEditing ? "edit" : "create");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="template-name">
            Template Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="template-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Warm Referral Request"
            maxLength={150}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="template-category">Category</Label>
          <Select
            value={category}
            onValueChange={(value) =>
              setCategory(value as OutreachTemplateCategory)
            }
          >
            <SelectTrigger id="template-category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OUTREACH_TEMPLATE_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {OUTREACH_CATEGORY_META[cat].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="template-subject">Subject Line (optional)</Label>
          <Input
            ref={subjectInputRef}
            id="template-subject"
            value={subjectTemplate}
            onFocus={() => setFocusedField("subject")}
            onChange={(e) => setSubjectTemplate(e.target.value)}
            placeholder="e.g. Quick question about {{roleTitle}} at {{companyName}}"
            maxLength={300}
          />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="template-body">
              Message Body <span className="text-destructive">*</span>
            </Label>
            <span className="text-[11px] text-muted-foreground">
              Click a chip to insert at cursor
            </span>
          </div>

          <div
            className="flex flex-wrap gap-1.5"
            aria-label="Template variable chips"
          >
            {OUTREACH_VARIABLE_CHIPS.map((chip) => (
              <Button
                key={chip.key}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => insertVariablePlaceholder(chip.placeholder)}
                className="font-mono text-[11px]"
                title={chip.label}
              >
                + {chip.placeholder}
              </Button>
            ))}
          </div>

          <Textarea
            ref={bodyTextareaRef}
            id="template-body"
            rows={7}
            value={bodyTemplate}
            onFocus={() => setFocusedField("body")}
            onChange={(e) => setBodyTemplate(e.target.value)}
            placeholder="Hi {{contactFirstName}},&#10;&#10;I saw the {{roleTitle}} opening at {{companyName}}..."
            maxLength={10000}
            required
          />
        </div>
      </div>

      {bodyTemplate.trim() || subjectTemplate.trim() ? (
        <div className="space-y-1.5 rounded-lg border bg-muted/25 p-3">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" />
            Live Sample Preview (Elena Rostova · Vercel)
          </p>
          {renderedSubjectPreview ? (
            <p className="text-xs font-semibold text-foreground">
              Subject: {renderedSubjectPreview}
            </p>
          ) : null}
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground/90">
            {renderedBodyPreview}
          </p>
        </div>
      ) : null}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
          {isEditing ? "Save Template" : "Create Template"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function OutreachTemplatesManager({
  templates,
  previewUserContext,
  onTemplateCreated,
  onTemplateUpdated,
  onTemplateDeleted,
}: OutreachTemplatesManagerProps) {
  const [categoryFilter, setCategoryFilter] = useState<
    OutreachTemplateCategory | "ALL"
  >("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] =
    useState<OutreachTemplateRecord | null>(null);
  const [confirmDelete, setConfirmDelete] =
    useState<OutreachTemplateRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredTemplates = useMemo(() => {
    if (categoryFilter === "ALL") return templates;
    return templates.filter((tpl) => tpl.category === categoryFilter);
  }, [categoryFilter, templates]);

  function openCreateDialog() {
    setEditingTemplate(null);
    setDialogOpen(true);
  }

  function openEditDialog(tpl: OutreachTemplateRecord) {
    setEditingTemplate(tpl);
    setDialogOpen(true);
  }

  async function handleCopyTemplate(tpl: OutreachTemplateRecord) {
    const content = tpl.subjectTemplate
      ? `Subject: ${tpl.subjectTemplate}\n\n${tpl.bodyTemplate}`
      : tpl.bodyTemplate;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(tpl.id);
      toast.success(`Copied "${tpl.name}" template`);
      setTimeout(() => {
        setCopiedId((curr) => (curr === tpl.id ? null : curr));
      }, 1800);
    } catch {
      toast.error("Clipboard copy is unavailable in this browser context");
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const result = await deleteOutreachTemplateAction(confirmDelete.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const deletedName = confirmDelete.name;
      const deletedId = confirmDelete.id;
      setConfirmDelete(null);
      onTemplateDeleted(deletedId);
      toast.success(`Deleted "${deletedName}"`);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={categoryFilter}
            onValueChange={(value) =>
              setCategoryFilter(value as OutreachTemplateCategory | "ALL")
            }
          >
            <SelectTrigger
              aria-label="Filter templates by category"
              className="w-[200px]"
            >
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All categories</SelectItem>
              {OUTREACH_TEMPLATE_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {OUTREACH_CATEGORY_META[cat].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <p className="text-xs text-muted-foreground">
            Supports{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
              {"{{contactFirstName}}"}
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
              {"{{companyName}}"}
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
              {"{{roleTitle}}"}
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
              {"{{myHeadline}}"}
            </code>
            , and{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
              {"{{linkedinUrl}}"}
            </code>
            .
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={openCreateDialog}
          className="self-start sm:self-auto"
        >
          <Plus className="size-4" />
          New Template
        </Button>
      </div>

      {templates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
          <MessageSquarePlus className="mb-3 size-8 text-muted-foreground/70" />
          <h2 className="text-base font-semibold">No outreach templates yet</h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Create reusable templates with safe variable placeholders to generate tailored outreach directly inside any application drawer.
          </p>
          <Button type="button" className="mt-4" onClick={openCreateDialog}>
            <Plus className="size-4" />
            Create Your First Template
          </Button>
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-12 text-center">
          <FileCode2 className="mb-2 size-7 text-muted-foreground/70" />
          <h2 className="text-base font-semibold">
            No templates in this category
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => setCategoryFilter("ALL")}
          >
            Show all templates
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredTemplates.map((tpl) => {
            const catMeta = OUTREACH_CATEGORY_META[tpl.category];
            const isCopied = copiedId === tpl.id;

            return (
              <article
                key={tpl.id}
                data-testid={`template-card-${tpl.id}`}
                className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 shadow-2xs"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-semibold text-foreground">
                          {tpl.name}
                        </h3>
                        <Badge variant="outline" className={catMeta.badgeClass}>
                          {catMeta.label}
                        </Badge>
                      </div>
                      {tpl.subjectTemplate ? (
                        <p className="truncate text-xs text-muted-foreground">
                          <span className="font-medium text-foreground/80">
                            Subject:
                          </span>{" "}
                          {tpl.subjectTemplate}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Copy ${tpl.name}`}
                        onClick={() => void handleCopyTemplate(tpl)}
                      >
                        {isCopied ? (
                          <Check className="size-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Edit ${tpl.name}`}
                        onClick={() => openEditDialog(tpl)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Delete ${tpl.name}`}
                        onClick={() => setConfirmDelete(tpl)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-muted/25 p-3 font-sans text-xs leading-relaxed text-foreground/90">
                    {tpl.bodyTemplate}
                  </pre>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingTemplate
                ? `Edit "${editingTemplate.name}"`
                : "New Outreach Template"}
            </DialogTitle>
            <DialogDescription>
              Use variable chips to auto-fill contact, application, and profile details in one click.
            </DialogDescription>
          </DialogHeader>
          {dialogOpen ? (
            <TemplateEditorBody
              key={editingTemplate?.id ?? "new"}
              template={editingTemplate}
              previewUserContext={previewUserContext}
              onCancel={() => setDialogOpen(false)}
              onSaved={(saved, mode) => {
                if (mode === "create") {
                  onTemplateCreated(saved);
                } else {
                  onTemplateUpdated(saved);
                }
                setDialogOpen(false);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Delete outreach template?"
        description={
          confirmDelete
            ? `This will permanently delete "${confirmDelete.name}".`
            : "This action cannot be undone."
        }
        confirmLabel="Delete Template"
        pending={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
