import { requireSession } from "@/lib/session";
import { listDocuments } from "@/server/services/document.service";
import { DocumentLibraryClient } from "@/components/documents/document-library-client";

export default async function DocumentsPage() {
  const session = await requireSession();
  const documents = await listDocuments(session.user.id);

  return <DocumentLibraryClient documents={documents} />;
}
