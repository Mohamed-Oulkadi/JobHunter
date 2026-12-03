"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  Eye,
  FileText,
  Link2,
  Loader2,
  Plus,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import {
  attachDocumentAction,
  detachDocumentAction,
} from "@/app/(workspace)/documents/actions";
import {
  PdfPreviewDialog,
  type PreviewableDocument,
} from "@/components/documents/pdf-preview-dialog";
import { UploadDocumentForm } from "@/components/documents/upload-document-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DocumentRecord } from "@/db/schema";
import {
  DOCUMENT_TYPE_META,
  formatFileSize,
  formatShortTimestamp,
} from "@/lib/workspace/constants";
import type { DocumentWithUsage } from "@/server/services/document.service";

interface DocumentsTabProps {
  applicationId: string;
  attachedDocuments: DocumentRecord[];
  allDocuments: DocumentWithUsage[];
}

export function DocumentsTab({
  applicationId,
  attachedDocuments,
  allDocuments,
}: DocumentsTabProps) {
  const router = useRouter();
  const [selectedDocId, setSelectedDocId] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [detachingId, setDetachingId] = useState<string | null>(null);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<PreviewableDocument | null>(null);

  const attachedIds = new Set(attachedDocuments.map((doc) => doc.id));
  const availableDocuments = allDocuments.filter(
    (doc) => !attachedIds.has(doc.id),
  );

  async function handleAttachExisting() {
    if (!selectedDocId) return;
    setAttaching(true);
    try {
      const result = await attachDocumentAction(applicationId, selectedDocId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setSelectedDocId("");
      toast.success("Document attached to application");
      router.refresh();
    } finally {
      setAttaching(false);
    }
  }

  async function handleDetach(documentId: string) {
    setDetachingId(documentId);
    try {
      const result = await detachDocumentAction(applicationId, documentId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Document detached from application");
      router.refresh();
    } finally {
      setDetachingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-medium">Attach Document</h3>
            <p className="text-xs text-muted-foreground">
              Link an existing PDF from your library or upload a new tailored version.
            </p>
          </div>
          <Button
            type="button"
            variant={showUploadForm ? "outline" : "secondary"}
            size="sm"
            onClick={() => setShowUploadForm((prev) => !prev)}
          >
            <Plus className="size-3.5" />
            {showUploadForm ? "Close Upload Form" : "Upload New PDF"}
          </Button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Select
            value={selectedDocId}
            onValueChange={setSelectedDocId}
            disabled={availableDocuments.length === 0 || attaching}
          >
            <SelectTrigger aria-label="Select existing document" className="flex-1 bg-background">
              <SelectValue
                placeholder={
                  availableDocuments.length === 0
                    ? "All library documents are already attached"
                    : "Choose from Document Library..."
                }
              />
            </SelectTrigger>
            <SelectContent>
              {availableDocuments.map((doc) => (
                <SelectItem key={doc.id} value={doc.id}>
                  {doc.label} ({DOCUMENT_TYPE_META[doc.docType].label} · {doc.language})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleAttachExisting()}
            disabled={!selectedDocId || attaching}
          >
            {attaching ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Link2 className="size-3.5" />
            )}
            Attach
          </Button>
        </div>

        {showUploadForm ? (
          <div className="border-t pt-4">
            <UploadDocumentForm
              applicationId={applicationId}
              submitLabel="Upload & Attach PDF"
              onSuccess={() => setShowUploadForm(false)}
              onCancel={() => setShowUploadForm(false)}
            />
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-medium text-muted-foreground">
          Attached Documents ({attachedDocuments.length})
        </h3>

        {attachedDocuments.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No PDFs attached to this application yet.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {attachedDocuments.map((doc) => {
              const typeMeta = DOCUMENT_TYPE_META[doc.docType];
              const isDetaching = detachingId === doc.id;

              return (
                <li
                  key={doc.id}
                  className="flex flex-col gap-3 rounded-lg border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate text-sm font-medium text-foreground">
                        {doc.label}
                      </span>
                      <Badge variant="outline" className={typeMeta.badgeClass}>
                        {typeMeta.label}
                      </Badge>
                      <Badge variant="secondary">{doc.language}</Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {doc.originalFileName} · {formatFileSize(doc.fileSizeBytes)} ·
                      Uploaded {formatShortTimestamp(doc.uploadedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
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
                      size="xs"
                      disabled={isDetaching}
                      onClick={() => void handleDetach(doc.id)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      {isDetaching ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Unlink className="size-3.5" />
                      )}
                      Detach
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <PdfPreviewDialog
        document={previewDoc}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
      />
    </div>
  );
}
