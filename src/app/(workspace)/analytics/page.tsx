import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { requireSession } from "@/lib/session";
import { parseAnalyticsRangeParam } from "@/lib/validations/analytics.schema";
import { getSearchAnalytics } from "@/server/services/analytics.service";

interface AnalyticsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AnalyticsPage({
  searchParams,
}: AnalyticsPageProps) {
  const session = await requireSession();
  const resolvedParams = await searchParams;
  const range = parseAnalyticsRangeParam(resolvedParams.range);

  const analytics = await getSearchAnalytics(session.user.id, { range });

  return <AnalyticsDashboard analytics={analytics} />;
}
