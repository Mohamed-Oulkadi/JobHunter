"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FileText,
  KanbanSquare,
  Plug,
  Radar,
  UserCheck,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Pipeline", icon: KanbanSquare },
  { href: "/watchers", label: "Watchers", icon: Radar },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/profile", label: "Master Profile", icon: UserCheck },
  { href: "/settings", label: "Integrations", icon: Plug },
] as const;

interface WorkspaceNavProps {
  newDiscoveredJobsCount?: number;
}

export function WorkspaceNav({
  newDiscoveredJobsCount = 0,
}: WorkspaceNavProps) {
  const pathname = usePathname();

  return (
    <nav aria-label="Workspace navigation" className="flex flex-wrap items-center gap-1">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const isActive =
          href === "/" ? pathname === "/" : pathname.startsWith(href);
        const showWatchersBadge =
          href === "/watchers" && newDiscoveredJobsCount > 0;

        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-secondary text-foreground shadow-2xs"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            <span>{label}</span>
            {showWatchersBadge ? (
              <span
                aria-label={`${newDiscoveredJobsCount} new discovered jobs`}
                className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-none text-primary-foreground"
              >
                {newDiscoveredJobsCount > 99 ? "99+" : newDiscoveredJobsCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
