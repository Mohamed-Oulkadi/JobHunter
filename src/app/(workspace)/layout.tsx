import Link from "next/link";
import { Briefcase } from "lucide-react";
import { requireSession } from "@/lib/session";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { WorkspaceNav } from "@/components/workspace/workspace-nav";
import { countNewDiscoveredJobs } from "@/server/services/watcher.service";

export default async function WorkspaceLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await requireSession();
  const newDiscoveredJobsCount = await countNewDiscoveredJobs(session.user.id);

  return (
    <div className="min-h-screen bg-muted/20">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground"
            >
              <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs">
                <Briefcase className="size-4" />
              </span>
              <span>JobHunter</span>
            </Link>
            <WorkspaceNav newDiscoveredJobsCount={newDiscoveredJobsCount} />
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 text-right sm:flex">
              <div className="leading-tight">
                {session.user.name ? (
                  <p className="text-xs font-medium text-foreground">
                    {session.user.name}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {session.user.email}
                </p>
              </div>
            </div>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
