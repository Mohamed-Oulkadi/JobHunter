"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  deleteApplicationAction,
  updateApplicationAction,
} from "@/app/(workspace)/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ApplicationStatus, JobApplication } from "@/db/schema";
import {
  ALL_PIPELINE_STATUSES,
  STATUS_META,
  WORK_MODE_META,
} from "@/lib/workspace/constants";
import type { ApplicationDetail } from "@/server/services/application.service";
import type { DocumentWithUsage } from "@/server/services/document.service";
import type {
  ApplicationFitReport,
  TailoringDraftPackage,
} from "@/server/services";
import type { DraftsResult } from "@/server/tailoring";
import { DocumentsTab } from "./drawer/documents-tab";
import { NotesTab } from "./drawer/notes-tab";
import { OverviewTab } from "./drawer/overview-tab";
import { TailoringTab } from "./drawer/tailoring-tab";
import { TimelineTab } from "./drawer/timeline-tab";

export type DrawerTabKey =
  | "overview"
  | "tailoring"
  | "timeline"
  | "documents"
  | "notes";

interface ApplicationDrawerProps {
  selectedAppId: string | null;
  resolvedAppId: string | null;
  applicationDetail: ApplicationDetail | null;
  applicationFit: ApplicationFitReport | null;
  fallbackApplication: JobApplication | null;
  allDocuments: DocumentWithUsage[];
  todayIso: string;
  onClose: () => void;
  onApplicationUpdated: (updated: JobApplication) => void;
  onApplicationDeleted: (applicationId: string) => void;
}

interface ApplicationDrawerBodyProps {
  selectedAppId: string;
  resolvedAppId: string | null;
  applicationDetail: ApplicationDetail | null;
  applicationFit: ApplicationFitReport | null;
  fallbackApplication: JobApplication | null;
  allDocuments: DocumentWithUsage[];
  todayIso: string;
  onClose: () => void;
  onRequestDelete: (target: JobApplication) => void;
  onApplicationUpdated: (updated: JobApplication) => void;
}

function ApplicationDrawerBody({
  selectedAppId,
  resolvedAppId,
  applicationDetail,
  applicationFit,
  fallbackApplication,
  allDocuments,
  todayIso,
  onClose,
  onRequestDelete,
  onApplicationUpdated,
}: ApplicationDrawerBodyProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DrawerTabKey>("overview");
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [manualFitOverride, setManualFitOverride] = useState<{
    baseRef: ApplicationFitReport | null;
    report: ApplicationFitReport;
  } | null>(null);
  const [generatedDrafts, setGeneratedDrafts] = useState<DraftsResult | null>(
    null,
  );

  const isSynced =
    resolvedAppId === selectedAppId &&
    applicationDetail !== null &&
    applicationDetail.id === selectedAppId;

  const isLoading = resolvedAppId !== selectedAppId;
  const headerSummary = isSynced ? applicationDetail : fallbackApplication;
  const propFitReport =
    isSynced && applicationFit?.applicationId === applicationDetail.id
      ? applicationFit
      : null;
  const effectiveFitReport =
    manualFitOverride && manualFitOverride.baseRef === applicationFit
      ? manualFitOverride.report
      : propFitReport;

  async function handleQuickStatusChange(nextStatus: ApplicationStatus) {
    if (!headerSummary || nextStatus === headerSummary.status) return;
    const previousStatus = headerSummary.status;

    setStatusUpdating(true);
    try {
      const result = await updateApplicationAction(headerSummary.id, {
        status: nextStatus,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      onApplicationUpdated(result.data);
      router.refresh();
      if (previousStatus === "SAVED" && nextStatus === "APPLIED") {
        toast.success("Moved to Applied — applied date logged");
      } else {
        toast.success(`Stage updated to ${STATUS_META[nextStatus].label}`);
      }
    } finally {
      setStatusUpdating(false);
    }
  }

  if (headerSummary) {
    return (
      <>
        <SheetHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="truncate">
                  {headerSummary.companyName}
                </SheetTitle>
                <Badge
                  variant="outline"
                  className={WORK_MODE_META[headerSummary.workMode].badgeClass}
                >
                  {WORK_MODE_META[headerSummary.workMode].label}
                </Badge>
              </div>
              <SheetDescription className="truncate">
                {headerSummary.roleTitle}
              </SheetDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={headerSummary.status}
                onValueChange={(value) =>
                  void handleQuickStatusChange(value as ApplicationStatus)
                }
                disabled={statusUpdating}
              >
                <SelectTrigger
                  aria-label="Application status"
                  className="h-8 w-[180px] text-xs font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALL_PIPELINE_STATUSES.map((statusOption) => (
                    <SelectItem key={statusOption} value={statusOption}>
                      {STATUS_META[statusOption].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRequestDelete(headerSummary)}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
                Delete
              </Button>
            </div>
          </div>
        </SheetHeader>

        {isSynced ? (
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as DrawerTabKey)}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="border-b px-6 py-2.5">
              <TabsList className="w-full justify-start overflow-x-auto">
                <TabsTrigger value="overview">
                  Overview &amp; Job Snapshot
                </TabsTrigger>
                <TabsTrigger value="tailoring">
                  Fit &amp; Tailoring
                  {effectiveFitReport?.hasJobDescription
                    ? ` (${effectiveFitReport.fit.matchScore}%)`
                    : ""}
                </TabsTrigger>
                <TabsTrigger value="timeline">
                  Timeline ({applicationDetail.events.length})
                </TabsTrigger>
                <TabsTrigger value="documents">
                  Documents ({applicationDetail.documents.length})
                </TabsTrigger>
                <TabsTrigger value="notes">Notes</TabsTrigger>
              </TabsList>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <TabsContent value="overview">
                <OverviewTab
                  key={`${applicationDetail.id}-${String(applicationDetail.updatedAt)}`}
                  application={applicationDetail}
                  matchedKeywords={effectiveFitReport?.fit.matchedSkills ?? []}
                  onApplicationUpdated={onApplicationUpdated}
                />
              </TabsContent>
              <TabsContent value="tailoring">
                <TailoringTab
                  applicationId={applicationDetail.id}
                  fitReport={effectiveFitReport}
                  drafts={generatedDrafts}
                  onFitReportUpdated={(report) =>
                    setManualFitOverride({
                      baseRef: applicationFit,
                      report,
                    })
                  }
                  onDraftsGenerated={(pkg: TailoringDraftPackage) => {
                    setManualFitOverride({
                      baseRef: applicationFit,
                      report: pkg,
                    });
                    setGeneratedDrafts(pkg.drafts);
                  }}
                />
              </TabsContent>
              <TabsContent value="timeline">
                <TimelineTab
                  key={applicationDetail.id}
                  applicationId={applicationDetail.id}
                  events={applicationDetail.events}
                  todayIso={todayIso}
                />
              </TabsContent>
              <TabsContent value="documents">
                <DocumentsTab
                  key={applicationDetail.id}
                  applicationId={applicationDetail.id}
                  attachedDocuments={applicationDetail.documents}
                  allDocuments={allDocuments}
                />
              </TabsContent>
              <TabsContent value="notes">
                <NotesTab
                  key={applicationDetail.id}
                  application={applicationDetail}
                  onApplicationUpdated={onApplicationUpdated}
                />
              </TabsContent>
            </div>
          </Tabs>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Loading application details...
          </div>
        )}
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Loading Application</SheetTitle>
          <SheetDescription>Fetching application details...</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Loading application details...
        </div>
      </>
    );
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle>Application Not Found</SheetTitle>
        <SheetDescription>
          This application no longer exists or is not accessible.
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm text-muted-foreground">
          Return to your pipeline to view active applications.
        </p>
        <Button type="button" variant="outline" onClick={onClose}>
          Close Drawer
        </Button>
      </div>
    </>
  );
}

export function ApplicationDrawer({
  selectedAppId,
  resolvedAppId,
  applicationDetail,
  applicationFit,
  fallbackApplication,
  allDocuments,
  todayIso,
  onClose,
  onApplicationUpdated,
  onApplicationDeleted,
}: ApplicationDrawerProps) {
  const router = useRouter();
  const [deleteTarget, setDeleteTarget] = useState<JobApplication | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isOpen = Boolean(selectedAppId);

  async function handleDeleteApplication() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result = await deleteApplicationAction(deleteTarget.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      const deletedId = deleteTarget.id;
      const deletedCompany = deleteTarget.companyName;
      setDeleteTarget(null);
      onApplicationDeleted(deletedId);
      onClose();
      router.refresh();
      toast.success(`Deleted ${deletedCompany} application`);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Sheet
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <SheetContent>
          {selectedAppId ? (
            <ApplicationDrawerBody
              key={selectedAppId}
              selectedAppId={selectedAppId}
              resolvedAppId={resolvedAppId}
              applicationDetail={applicationDetail}
              applicationFit={applicationFit}
              fallbackApplication={fallbackApplication}
              allDocuments={allDocuments}
              todayIso={todayIso}
              onClose={onClose}
              onRequestDelete={setDeleteTarget}
              onApplicationUpdated={onApplicationUpdated}
            />
          ) : (
            <SheetHeader className="sr-only">
              <SheetTitle>Application Details</SheetTitle>
            </SheetHeader>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete job application?"
        description={
          deleteTarget
            ? `This will permanently delete "${deleteTarget.companyName} — ${deleteTarget.roleTitle}" along with its timeline events. Linked PDFs remain in your Document Library.`
            : "This action cannot be undone."
        }
        confirmLabel="Delete Application"
        pending={deleting}
        onConfirm={handleDeleteApplication}
      />
    </>
  );
}
