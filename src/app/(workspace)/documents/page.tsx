import { requireSession } from "@/lib/session";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function DocumentsPlaceholderPage() {
  const session = await requireSession();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Documents Vault</CardTitle>
        <CardDescription>
          Protected route verified for {session.user.email}.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Document upload and management UI will be added in a subsequent milestone.
      </CardContent>
    </Card>
  );
}
