"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, UserCheck, Users } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  ContactRecord,
  OutreachTemplateRecord,
} from "@/db/schema/contacts";
import type { OutreachVariables } from "@/lib/templates/render-outreach";
import type { ContactWithApplications } from "@/server/services/contact.service";
import { ContactsDirectory } from "./contacts-directory";
import { OutreachTemplatesManager } from "./outreach-templates-manager";

interface ContactsShellProps {
  initialContacts: ContactWithApplications[];
  initialTemplates: OutreachTemplateRecord[];
  previewUserContext: Pick<
    OutreachVariables,
    "myName" | "myHeadline" | "linkedinUrl"
  >;
}

export function ContactsShell({
  initialContacts,
  initialTemplates,
  previewUserContext,
}: ContactsShellProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("contacts");

  const [contacts, setContacts] =
    useState<ContactWithApplications[]>(initialContacts);
  const [syncedContactsSource, setSyncedContactsSource] =
    useState<ContactWithApplications[]>(initialContacts);

  if (initialContacts !== syncedContactsSource) {
    setSyncedContactsSource(initialContacts);
    setContacts(initialContacts);
  }

  const [templates, setTemplates] =
    useState<OutreachTemplateRecord[]>(initialTemplates);
  const [syncedTemplatesSource, setSyncedTemplatesSource] =
    useState<OutreachTemplateRecord[]>(initialTemplates);

  if (initialTemplates !== syncedTemplatesSource) {
    setSyncedTemplatesSource(initialTemplates);
    setTemplates(initialTemplates);
  }

  const referralCount = contacts.filter(
    (contact) => contact.relationship === "REFERRAL",
  ).length;

  function mergeSavedContact(saved: ContactRecord, mode: "create" | "edit") {
    if (mode === "create") {
      setContacts((prev) => [
        {
          ...saved,
          linkedApplicationCount: 0,
          linkedApplications: [],
        },
        ...prev,
      ]);
    } else {
      setContacts((prev) =>
        prev.map((item) =>
          item.id === saved.id
            ? {
                ...saved,
                linkedApplicationCount: item.linkedApplicationCount,
                linkedApplications: item.linkedApplications,
              }
            : item,
        ),
      );
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Contacts &amp; Outreach CRM
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track recruiters, hiring managers, and referrals alongside reusable outreach message templates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background px-3.5 py-2 text-xs text-muted-foreground shadow-2xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Users className="size-3.5 text-primary" />
            {contacts.length} contact{contacts.length === 1 ? "" : "s"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <UserCheck className="size-3.5 text-purple-600 dark:text-purple-400" />
            {referralCount} referral{referralCount === 1 ? "" : "s"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <FileText className="size-3.5" />
            {templates.length} template{templates.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="space-y-4"
      >
        <TabsList className="w-fit">
          <TabsTrigger value="contacts">
            Contacts ({contacts.length})
          </TabsTrigger>
          <TabsTrigger value="templates">
            Outreach Templates ({templates.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="contacts">
          <ContactsDirectory
            contacts={contacts}
            onContactCreated={(created) => mergeSavedContact(created, "create")}
            onContactUpdated={(updated) => mergeSavedContact(updated, "edit")}
            onContactDeleted={(contactId) => {
              setContacts((prev) => prev.filter((c) => c.id !== contactId));
              router.refresh();
            }}
          />
        </TabsContent>

        <TabsContent value="templates">
          <OutreachTemplatesManager
            templates={templates}
            previewUserContext={previewUserContext}
            onTemplateCreated={(created) => {
              setTemplates((prev) =>
                [...prev, created].sort(
                  (a, b) =>
                    a.category.localeCompare(b.category) ||
                    a.name.localeCompare(b.name),
                ),
              );
              router.refresh();
            }}
            onTemplateUpdated={(updated) => {
              setTemplates((prev) =>
                prev.map((item) => (item.id === updated.id ? updated : item)),
              );
              router.refresh();
            }}
            onTemplateDeleted={(templateId) => {
              setTemplates((prev) =>
                prev.filter((item) => item.id !== templateId),
              );
              router.refresh();
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
