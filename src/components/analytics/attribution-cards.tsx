import Link from "next/link";
import { Sparkles, UserCheck2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { SearchAnalytics } from "@/server/services/analytics.service";
import { cn } from "@/lib/utils";

interface AttributionCardsProps {
  referralBreakdown: SearchAnalytics["referralBreakdown"];
  matchScoreCorrelation: SearchAnalytics["matchScoreCorrelation"];
}

export function AttributionCards({
  referralBreakdown,
  matchScoreCorrelation,
}: AttributionCardsProps) {
  const { referral, direct, referralLiftPoints } = referralBreakdown;
  const channels = [
    {
      id: "referral",
      label: "Referral-Linked Applications",
      description: "Attached to >=1 Referral contact",
      stats: referral,
      barClass: "bg-emerald-500 dark:bg-emerald-400",
    },
    {
      id: "direct",
      label: "Direct & Cold Applications",
      description: "No Referral contact linked",
      stats: direct,
      barClass: "bg-slate-400 dark:bg-slate-500",
    },
  ] as const;

  const liftBadge =
    referralLiftPoints === null
      ? {
          text:
            referral.totalApplied === 0
              ? "No referral apps in range"
              : "Need direct baseline",
          variant: "outline" as const,
        }
      : referralLiftPoints > 0
        ? {
            text: `+${referralLiftPoints} pts interview lift`,
            variant: "secondary" as const,
          }
        : referralLiftPoints < 0
          ? {
              text: `${referralLiftPoints} pts vs Direct`,
              variant: "outline" as const,
            }
          : {
              text: "Even with Direct",
              variant: "outline" as const,
            };

  return (
    <section
      aria-label="Channel and fit attribution"
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
    >
      <Card data-testid="referral-lift-card">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck2 className="size-4 text-muted-foreground" />
                Referral vs. Direct Conversion
              </CardTitle>
              <CardDescription className="mt-1">
                Compares interview progression when a referral contact is attached.
              </CardDescription>
            </div>
            <Badge
              variant={liftBadge.variant}
              className={cn(
                referralLiftPoints !== null &&
                  referralLiftPoints > 0 &&
                  "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300",
              )}
            >
              {liftBadge.text}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {channels.map((channel) => (
            <div key={channel.id} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <div>
                  <span className="font-medium text-foreground">
                    {channel.label}
                  </span>
                  <p className="text-xs text-muted-foreground">
                    {channel.stats.totalApplied} applied ·{" "}
                    {channel.stats.interviewsCount} interviews ·{" "}
                    {channel.stats.offersCount} offers
                  </p>
                </div>
                <span
                  data-testid={`channel-rate-${channel.id}`}
                  className="text-sm font-semibold tabular-nums text-foreground"
                >
                  {channel.stats.interviewRatePercent}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/70">
                <div
                  className={cn("h-full rounded-full", channel.barClass)}
                  style={{
                    width: `${
                      channel.stats.interviewRatePercent === 0
                        ? 0
                        : Math.max(4, channel.stats.interviewRatePercent)
                    }%`,
                  }}
                />
              </div>
            </div>
          ))}
          {referral.totalApplied === 0 && (
            <p className="text-xs text-muted-foreground">
              Link a contact with relationship{" "}
              <span className="font-medium text-foreground">Referral</span> inside
              an application or on{" "}
              <Link href="/contacts" className="underline hover:text-foreground">
                Contacts
              </Link>{" "}
              to measure referral lift.
            </p>
          )}
        </CardContent>
      </Card>

      <Card data-testid="match-score-card">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4 text-muted-foreground" />
                JD Match Score Correlation
              </CardTitle>
              <CardDescription className="mt-1">
                Interview conversion across Master Profile match score tiers.
              </CardDescription>
            </div>
            <Badge variant="outline" className="tabular-nums">
              {matchScoreCorrelation.analyzedAppliedCount} analyzed
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {matchScoreCorrelation.tiers.map((tier) => (
            <div key={tier.tierKey} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <div>
                  <span className="font-medium text-foreground">
                    {tier.rangeLabel}
                  </span>{" "}
                  <span className="text-xs text-muted-foreground">
                    ({tier.label})
                  </span>
                  <p className="text-xs text-muted-foreground">
                    {tier.applicationsCount} applied · {tier.interviewsCount}{" "}
                    interviews · {tier.offersCount} offers
                  </p>
                </div>
                <span
                  data-testid={`match-tier-rate-${tier.tierKey}`}
                  className="text-sm font-semibold tabular-nums text-foreground"
                >
                  {tier.interviewRatePercent}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/70">
                <div
                  className={cn(
                    "h-full rounded-full",
                    tier.tierKey === "HIGH"
                      ? "bg-emerald-500 dark:bg-emerald-400"
                      : tier.tierKey === "MEDIUM"
                        ? "bg-indigo-500 dark:bg-indigo-400"
                        : "bg-amber-500 dark:bg-amber-400",
                  )}
                  style={{
                    width: `${
                      tier.interviewRatePercent === 0
                        ? 0
                        : Math.max(4, tier.interviewRatePercent)
                    }%`,
                  }}
                />
              </div>
            </div>
          ))}
          {matchScoreCorrelation.unanalyzedAppliedCount > 0 && (
            <p className="text-xs text-muted-foreground">
              {matchScoreCorrelation.unanalyzedAppliedCount} submitted role
              {matchScoreCorrelation.unanalyzedAppliedCount === 1 ? "" : "s"}{" "}
              not yet scored. Open any role in{" "}
              <Link href="/" className="underline hover:text-foreground">
                Pipeline
              </Link>{" "}
              and run Analyze JD Fit Match.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
