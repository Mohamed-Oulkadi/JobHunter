import { requireSession } from "@/lib/session";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function WorkspaceHomePage() {
  const session = await requireSession();

  return (
    <Card>
      <CardHeader>
        <CardTitle>JobHunter Workspace</CardTitle>
        <CardDescription>
          Authenticated as {session.user.name} ({session.user.email}).
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Milestone 1 foundation initialized: database schema, Better Auth session protection,
        storage provider, and domain services are active. Kanban, table, and drawer UI
        views will be added in upcoming milestones.
      </CardContent>
    </Card>
  );
}
