"use client";

import { Download, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DocumentType } from "@/db/schema";
import {
  DOCUMENT_TYPE_META,
  formatFileSize,
} from "@/lib/workspace/constants";

export interface PreviewableDocument {
  id: string;
  label: string;
  docType: DocumentType;
  language: string;
  originalFileName: string;
  fileSizeBytes: number;
}

interface PdfPreviewDialogProps {
  document: PreviewableDocument | null;
  onOpenChange: (open: boolean) => void;
}

export function PdfPreviewDialog({
  document,
  onOpenChange,
}: PdfPreviewDialogProps) {
  const inlineUrl = document ? `/api/documents/${document.id}` : "";
  const downloadUrl = document ? `/api/documents/${document.id}?download=1` : "";
  const docMeta = document ? DOCUMENT_TYPE_META[document.docType] : null;

  return (
    <Dialog open={Boolean(document)} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88vh] max-w-5xl flex-col gap-3 p-0">
        {document ? (
          <>
            <DialogHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b px-6 py-4 pr-12">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="truncate text-base">
                    {document.label}
                  </DialogTitle>
                  {docMeta ? (
                    <Badge variant="outline" className={docMeta.badgeClass}>
                      {docMeta.label}
                    </Badge>
                  ) : null}
                  <Badge variant="secondary">{document.language}</Badge>
                </div>
                <DialogDescription className="truncate text-xs">
                  {document.originalFileName} · {formatFileSize(document.fileSizeBytes)}
                </DialogDescription>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={downloadUrl}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Download className="size-3.5" />
                  Download
                </a>
                <a
                  href={inlineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <ExternalLink className="size-3.5" />
                  Open in new tab
                </a>
              </div>
            </DialogHeader>

            <div className="min-h-0 flex-1 overflow-hidden px-4 pb-4">
              <iframe
                src={inlineUrl}
                title={`PDF preview: ${document.label}`}
                className="h-full w-full rounded-lg border bg-muted/30"
              />
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
