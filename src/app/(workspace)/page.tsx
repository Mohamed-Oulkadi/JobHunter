import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { uuidSchema } from "@/lib/validations/common";
import { NotFoundError } from "@/server/errors";
import {
  getActionableFollowUps,
  getApplicationById,
  listApplications,
} from "@/server/services/application.service";
import {
  listContacts,
  listTemplates,
} from "@/server/services/contact.service";
import { listDocuments } from "@/server/services/document.service";
import { currentTimestampMs, todayIsoDate } from "@/server/services/helpers";
import { getTailoringForApplication } from "@/server/services/matching.service";
import { getDashboardMetrics } from "@/server/services/metrics.service";
import { getFullProfile } from "@/server/services/profile.service";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

interface WorkspaceHomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function WorkspaceLoadingFallback() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-xl border bg-background"
          />
        ))}
      </div>
      <div className="h-20 animate-pulse rounded-xl border bg-background" />
      <div className="h-96 animate-pulse rounded-xl border bg-background" />
    </div>
  );
}

export default async function WorkspaceHomePage({
  searchParams,
}: WorkspaceHomePageProps) {
  const session = await requireSession();
  const resolvedParams = await searchParams;
  const rawAppId =
    typeof resolvedParams.appId === "string"
      ? resolvedParams.appId.trim()
      : null;
  const validAppId =
    rawAppId && uuidSchema.safeParse(rawAppId).success ? rawAppId : null;

  const todayIso = todayIsoDate();
  const referenceNowMs = currentTimestampMs();

  const [
    metrics,
    applications,
    userDocuments,
    userContacts,
    outreachTemplates,
    fullProfile,
    selectedApplication,
    selectedApplicationFit,
    actionableFollowUps,
  ] = await Promise.all([
    getDashboardMetrics(session.user.id, todayIso),
    listApplications(session.user.id, {
      sortBy: "boardOrder",
      sortOrder: "asc",
    }),
    listDocuments(session.user.id),
    listContacts(session.user.id),
    listTemplates(session.user.id),
    getFullProfile(session.user.id),
    validAppId
      ? getApplicationById(session.user.id, validAppId)
      : Promise.resolve(null),
    validAppId
      ? getTailoringForApplication(session.user.id, validAppId).catch((error) => {
          if (error instanceof NotFoundError) return null;
          throw error;
        })
      : Promise.resolve(null),
    getActionableFollowUps(session.user.id, todayIso),
  ]);

  return (
    <Suspense fallback={<WorkspaceLoadingFallback />}>
      <WorkspaceShell
        initialApplications={applications}
        metrics={metrics}
        actionableFollowUps={actionableFollowUps}
        todayIso={todayIso}
        referenceNowMs={referenceNowMs}
        resolvedAppId={rawAppId}
        selectedApplication={selectedApplication}
        selectedApplicationFit={selectedApplicationFit}
        userDocuments={userDocuments}
        userContacts={userContacts}
        outreachTemplates={outreachTemplates}
        outreachUserContext={{
          myName: session.user.name ?? "",
          myHeadline: fullProfile.profile?.headline ?? null,
          linkedinUrl: fullProfile.profile?.linkedinUrl ?? null,
        }}
      />
    </Suspense>
  );
}
