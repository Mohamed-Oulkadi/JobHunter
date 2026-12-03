"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Download,
  Eye,
  FileText,
  FileUp,
  Loader2,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteDocumentAction,
  renameDocumentAction,
} from "@/app/(workspace)/documents/actions";
import {
  PdfPreviewDialog,
  type PreviewableDocument,
} from "@/components/documents/pdf-preview-dialog";
import { UploadDocumentForm } from "@/components/documents/upload-document-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DOCUMENT_TYPES, type DocumentType } from "@/db/schema";
import {
  DOCUMENT_TYPE_META,
  formatEventDate,
  formatFileSize,
} from "@/lib/workspace/constants";
import type { DocumentWithUsage } from "@/server/services/document.service";

interface DocumentLibraryClientProps {
  documents: DocumentWithUsage[];
}

export function DocumentLibraryClient({
  documents,
}: DocumentLibraryClientProps) {
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [docTypeFilter, setDocTypeFilter] = useState<DocumentType | "ALL">(
    "ALL",
  );
  const [languageFilter, setLanguageFilter] = useState<string>("ALL");

  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<PreviewableDocument | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [savingRename, setSavingRename] = useState(false);

  const [confirmDeleteDoc, setConfirmDeleteDoc] =
    useState<DocumentWithUsage | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const doc of documents) {
      langs.add(doc.language);
    }
    return Array.from(langs).sort((a, b) => a.localeCompare(b));
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (docTypeFilter !== "ALL" && doc.docType !== docTypeFilter) {
        return false;
      }
      if (languageFilter !== "ALL" && doc.language !== languageFilter) {
        return false;
      }
      if (q.length > 0) {
        const labelMatch = doc.label.toLowerCase().includes(q);
        const fileMatch = doc.originalFileName.toLowerCase().includes(q);
        if (!labelMatch && !fileMatch) {
          return false;
        }
      }
      return true;
    });
  }, [docTypeFilter, documents, languageFilter, searchQuery]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    docTypeFilter !== "ALL" ||
    languageFilter !== "ALL";

  function clearFilters() {
    setSearchQuery("");
    setDocTypeFilter("ALL");
    setLanguageFilter("ALL");
  }

  function startRename(doc: DocumentWithUsage) {
    setRenamingId(doc.id);
    setRenameValue(doc.label);
  }

  async function submitRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renamingId) return;

    const trimmed = renameValue.trim();
    if (!trimmed) {
      toast.error("Document label cannot be empty.");
      return;
    }

    setSavingRename(true);
    try {
      const result = await renameDocumentAction(renamingId, trimmed);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setRenamingId(null);
      toast.success("Document renamed");
      router.refresh();
    } finally {
      setSavingRename(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteDoc) return;
    setDeleting(true);
    try {
      const result = await deleteDocumentAction(confirmDeleteDoc.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      const deletedLabel = confirmDeleteDoc.label;
      setConfirmDeleteDoc(null);
      if (previewDoc?.id === confirmDeleteDoc.id) {
        setPreviewDoc(null);
      }
      toast.success(`Deleted "${deletedLabel}"`);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Document Library
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage reusable PDF resumes, cover letters, and supporting documents across your applications.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setUploadDialogOpen(true)}
          className="self-start sm:self-auto"
        >
          <FileUp className="size-4" />
          Upload PDF
        </Button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-2xs md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search label or filename..."
              aria-label="Search documents"
              className="pl-8"
            />
          </div>

          <Select
            value={docTypeFilter}
            onValueChange={(value) =>
              setDocTypeFilter(value as DocumentType | "ALL")
            }
          >
            <SelectTrigger aria-label="Filter by document type" className="w-[160px]">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All types</SelectItem>
              {DOCUMENT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {DOCUMENT_TYPE_META[type].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={languageFilter} onValueChange={setLanguageFilter}>
            <SelectTrigger aria-label="Filter by language" className="w-[140px]">
              <SelectValue placeholder="All languages" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All languages</SelectItem>
              {availableLanguages.map((lang) => (
                <SelectItem key={lang} value={lang}>
                  {lang}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
              Clear filters
            </Button>
          ) : null}
        </div>

        <p className="text-xs text-muted-foreground">
          Showing{" "}
          <strong className="font-medium text-foreground">
            {filteredDocuments.length}
          </strong>{" "}
          of{" "}
          <strong className="font-medium text-foreground">
            {documents.length}
          </strong>{" "}
          {documents.length === 1 ? "document" : "documents"}
        </p>
      </div>

      {documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
          <FileText className="mb-3 size-8 text-muted-foreground/70" />
          <h2 className="text-base font-semibold">No documents uploaded yet</h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Upload your tailored PDF resumes and cover letters here to preview, download, and attach them to any job application.
          </p>
          <Button
            type="button"
            className="mt-4"
            onClick={() => setUploadDialogOpen(true)}
          >
            <FileUp className="size-4" />
            Upload Your First PDF
          </Button>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-12 text-center">
          <h2 className="text-base font-semibold">No matching documents</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Try clearing your search query or document filters.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={clearFilters}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border bg-card shadow-2xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Language</TableHead>
                <TableHead>Usage</TableHead>
                <TableHead>Uploaded</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDocuments.map((doc) => {
                const typeMeta = DOCUMENT_TYPE_META[doc.docType];
                const isRenaming = renamingId === doc.id;
                const usageLabel =
                  doc.linkedApplicationCount === 1
                    ? "Used in 1 application"
                    : `Used in ${doc.linkedApplicationCount} applications`;

                return (
                  <TableRow key={doc.id}>
                    <TableCell className="min-w-[260px]">
                      {isRenaming ? (
                        <form
                          onSubmit={submitRename}
                          className="flex items-center gap-1.5"
                        >
                          <Input
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            aria-label="New document label"
                            maxLength={200}
                            className="h-8 text-sm"
                            autoFocus
                            disabled={savingRename}
                          />
                          <Button
                            type="submit"
                            size="icon-xs"
                            aria-label="Save rename"
                            disabled={savingRename}
                          >
                            {savingRename ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Check className="size-3.5" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Cancel rename"
                            onClick={() => setRenamingId(null)}
                            disabled={savingRename}
                          >
                            <X className="size-3.5" />
                          </Button>
                        </form>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 font-medium text-foreground">
                            <FileText className="size-4 shrink-0 text-muted-foreground" />
                            <span>{doc.label}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {doc.originalFileName} · {formatFileSize(doc.fileSizeBytes)}
                          </p>
                        </div>
                      )}
                    </TableCell>

                    <TableCell>
                      <Badge variant="outline" className={typeMeta.badgeClass}>
                        {typeMeta.label}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      <Badge variant="secondary">{doc.language}</Badge>
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          doc.linkedApplicationCount > 0
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "text-muted-foreground"
                        }
                      >
                        {usageLabel}
                      </Badge>
                    </TableCell>

                    <TableCell className="text-xs text-muted-foreground">
                      {formatEventDate(doc.uploadedAt)}
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => setPreviewDoc(doc)}
                        >
                          <Eye className="size-3.5" />
                          Preview
                        </Button>
                        <a
                          href={`/api/documents/${doc.id}?download=1`}
                          className={buttonVariants({ variant: "outline", size: "xs" })}
                        >
                          <Download className="size-3.5" />
                          Download
                        </a>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Rename ${doc.label}`}
                          onClick={() => startRename(doc)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Delete ${doc.label}`}
                          onClick={() => setConfirmDeleteDoc(doc)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload PDF Document</DialogTitle>
            <DialogDescription>
              Files are verified as PDF and stored outside the public web root (max 5 MB).
            </DialogDescription>
          </DialogHeader>
          <UploadDocumentForm
            onSuccess={() => setUploadDialogOpen(false)}
            onCancel={() => setUploadDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <PdfPreviewDialog
        document={previewDoc}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteDoc)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteDoc(null);
        }}
        title="Delete document?"
        description={
          confirmDeleteDoc
            ? confirmDeleteDoc.linkedApplicationCount > 0
              ? `"${confirmDeleteDoc.label}" is currently attached to ${confirmDeleteDoc.linkedApplicationCount} ${confirmDeleteDoc.linkedApplicationCount === 1 ? "application" : "applications"}. Deleting it will unlink it everywhere and permanently remove the stored PDF file.`
              : `This will permanently delete "${confirmDeleteDoc.label}" and remove the stored PDF file.`
            : "This action cannot be undone."
        }
        confirmLabel="Delete Document"
        pending={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
