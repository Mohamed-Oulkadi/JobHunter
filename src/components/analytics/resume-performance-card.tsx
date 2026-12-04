import Link from "next/link";
import { FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ResumePerformanceRow } from "@/server/services/analytics.service";

interface ResumePerformanceCardProps {
  rows: ResumePerformanceRow[];
}

export function ResumePerformanceCard({ rows }: ResumePerformanceCardProps) {
  const onlyUnattached = rows.length === 1 && rows[0]?.isUnattached;

  return (
    <Card data-testid="resume-performance-card">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-4 text-muted-foreground" />
              Resume Version Performance
            </CardTitle>
            <CardDescription className="mt-1">
              Conversion effectiveness segmented by attached PDF resume version.
            </CardDescription>
          </div>
          <Link
            href="/documents"
            className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Manage resumes →
          </Link>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs font-medium text-muted-foreground">
                <th className="pb-2 pr-4">Resume Version</th>
                <th className="pb-2 pr-3 text-right">Applied</th>
                <th className="pb-2 pr-3 text-right">Interviews</th>
                <th className="pb-2 pr-3 text-right">Offers</th>
                <th className="pb-2 text-right">Interview Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row) => (
                <tr
                  key={row.documentId ?? "unattached"}
                  data-testid={
                    row.isUnattached
                      ? "resume-row-unattached"
                      : `resume-row-${row.documentId}`
                  }
                  className="align-middle"
                >
                  <td className="py-2.5 pr-4">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          row.isUnattached
                            ? "text-muted-foreground italic"
                            : "font-medium text-foreground"
                        }
                      >
                        {row.label}
                      </span>
                      {row.language && (
                        <Badge variant="outline" className="text-[10px]">
                          {row.language}
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {row.applicationsCount}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {row.interviewsCount}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {row.offersCount}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center justify-end gap-2 tabular-nums">
                      <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:block">
                        <div
                          className="h-full rounded-full bg-indigo-500 dark:bg-indigo-400"
                          style={{ width: `${row.interviewRatePercent}%` }}
                        />
                      </div>
                      <span className="min-w-9 text-right font-semibold">
                        {row.interviewRatePercent}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {onlyUnattached && (
          <p className="rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            Upload your tailored resume PDFs in{" "}
            <Link href="/documents" className="font-medium underline">
              Documents
            </Link>{" "}
            and attach them inside an application drawer to compare conversion
            lift across resume versions.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
