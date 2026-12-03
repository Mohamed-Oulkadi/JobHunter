"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DOCUMENT_TYPES, type DocumentType } from "@/db/schema";
import {
  DOCUMENT_TYPE_META,
  formatFileSize,
} from "@/lib/workspace/constants";

const MAX_PDF_BYTES = 5 * 1024 * 1024;

export interface UploadedDocumentResponse {
  id: string;
  label: string;
  docType: DocumentType;
  language: string;
  originalFileName: string;
  fileSizeBytes: number;
  uploadedAt: string;
  attachedApplicationId: string | null;
}

interface UploadDocumentFormProps {
  applicationId?: string;
  onSuccess?: (uploaded: UploadedDocumentResponse) => void;
  onCancel?: () => void;
  submitLabel?: string;
}

function suggestLabelFromFilename(filename: string): string {
  const withoutExtension = filename.replace(/\.pdf$/i, "");
  return withoutExtension.replace(/[_-]+/g, " ").trim();
}

export function UploadDocumentForm({
  applicationId,
  onSuccess,
  onCancel,
  submitLabel = "Upload PDF",
}: UploadDocumentFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [labelManuallyEdited, setLabelManuallyEdited] = useState(false);
  const [docType, setDocType] = useState<DocumentType>("RESUME");
  const [language, setLanguage] = useState("EN");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setErrorMessage(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isPdfMime = file.type.toLowerCase() === "application/pdf";
    if (!isPdfMime && !lowerName.endsWith(".pdf")) {
      setErrorMessage("Only PDF (.pdf) documents can be uploaded.");
      setSelectedFile(null);
      return;
    }

    if (file.size <= 0) {
      setErrorMessage("Selected PDF file cannot be empty.");
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_PDF_BYTES) {
      setErrorMessage(
        `File is too large (${formatFileSize(file.size)}). Maximum allowed size is 5 MB.`,
      );
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
    if (!labelManuallyEdited) {
      setLabel(suggestLabelFromFilename(file.name));
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!selectedFile) {
      setErrorMessage("Please select a PDF file to upload.");
      return;
    }

    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setErrorMessage("Document label is required.");
      return;
    }

    const trimmedLang = language.trim() || "EN";
    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("label", trimmedLabel);
    formData.append("docType", docType);
    formData.append("language", trimmedLang);
    if (applicationId) {
      formData.append("applicationId", applicationId);
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as
        | UploadedDocumentResponse
        | { error?: string }
        | null;

      if (!response.ok) {
        const message =
          payload && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Failed to upload PDF document.";
        setErrorMessage(message);
        toast.error(message);
        return;
      }

      const uploaded = payload as UploadedDocumentResponse;
      toast.success(
        applicationId
          ? `"${uploaded.label}" uploaded and attached`
          : `"${uploaded.label}" uploaded to Document Library`,
      );

      setSelectedFile(null);
      setLabel("");
      setLabelManuallyEdited(false);
      setDocType("RESUME");
      setLanguage("EN");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      router.refresh();
      onSuccess?.(uploaded);
    } catch {
      const fallback = "Network error while uploading PDF. Please try again.";
      setErrorMessage(fallback);
      toast.error(fallback);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="pdf-file-input">
          PDF File <span className="text-destructive">*</span>
        </Label>
        <Input
          ref={fileInputRef}
          id="pdf-file-input"
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleFileChange}
          disabled={submitting}
          className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-foreground"
        />
        <p className="text-xs text-muted-foreground">
          {selectedFile
            ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
            : "PDF only, up to 5 MB."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="doc-label-input">
            Document Label <span className="text-destructive">*</span>
          </Label>
          <Input
            id="doc-label-input"
            value={label}
            onChange={(e) => {
              setLabel(e.target.value);
              setLabelManuallyEdited(true);
            }}
            placeholder="e.g. Backend Resume 2026 (EN)"
            disabled={submitting}
            maxLength={200}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="doc-type-select">Document Type</Label>
          <Select
            value={docType}
            onValueChange={(value) => setDocType(value as DocumentType)}
            disabled={submitting}
          >
            <SelectTrigger id="doc-type-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {DOCUMENT_TYPE_META[type].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="doc-language-input">Language</Label>
          <Input
            id="doc-language-input"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            placeholder="EN"
            maxLength={16}
            disabled={submitting}
          />
        </div>
      </div>

      {errorMessage ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {errorMessage}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" disabled={submitting}>
          {submitting ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <FileUp className="size-3.5" />
          )}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
