import { ContactsShell } from "@/components/contacts/contacts-shell";
import { requireSession } from "@/lib/session";
import {
  listContacts,
  listTemplates,
} from "@/server/services/contact.service";
import { getFullProfile } from "@/server/services/profile.service";

export default async function ContactsPage() {
  const session = await requireSession();

  const [contacts, templates, fullProfile] = await Promise.all([
    listContacts(session.user.id),
    listTemplates(session.user.id),
    getFullProfile(session.user.id),
  ]);

  return (
    <ContactsShell
      initialContacts={contacts}
      initialTemplates={templates}
      previewUserContext={{
        myName: session.user.name ?? "",
        myHeadline: fullProfile.profile?.headline ?? null,
        linkedinUrl: fullProfile.profile?.linkedinUrl ?? null,
      }}
    />
  );
}
