import { WatchersShell } from "@/components/watchers/watchers-shell";
import { requireSession } from "@/lib/session";
import { discoveredJobsFilterSchema } from "@/lib/validations/watchers.schema";
import {
  listDiscoveredJobs,
  listWatchers,
} from "@/server/services/watcher.service";

interface WatchersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function pickSingleParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

export default async function WatchersPage({ searchParams }: WatchersPageProps) {
  const session = await requireSession();
  const params = await searchParams;

  const filterParse = discoveredJobsFilterSchema.safeParse({
    status: pickSingleParam(params.status),
    watcherId: pickSingleParam(params.watcherId) || undefined,
    minScore: pickSingleParam(params.minScore),
  });

  const filters = filterParse.success
    ? filterParse.data
    : { status: "NEW" as const, minScore: 0 };

  const [watchers, inbox] = await Promise.all([
    listWatchers(session.user.id),
    listDiscoveredJobs(session.user.id, filters),
  ]);

  return (
    <WatchersShell initialWatchers={watchers} initialInbox={inbox} />
  );
}
