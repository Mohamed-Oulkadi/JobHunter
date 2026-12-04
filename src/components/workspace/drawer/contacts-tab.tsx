"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  Unlink,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import {
  createAndLinkContactAction,
  linkContactToApplicationAction,
  markContactReachedOutAction,
  unlinkContactFromApplicationAction,
} from "@/app/(workspace)/contacts/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CONTACT_RELATIONSHIPS,
  type ContactRelationship,
  type OutreachTemplateRecord,
} from "@/db/schema/contacts";
import {
  CONTACT_RELATIONSHIP_META,
  OUTREACH_CATEGORY_META,
} from "@/lib/contacts/constants";
import {
  extractFirstName,
  renderOutreachTemplate,
  type OutreachVariables,
} from "@/lib/templates/render-outreach";
import { formatEventDate } from "@/lib/workspace/constants";
import type { LinkedApplicationContact } from "@/server/services/application.service";
import type { ContactWithApplications } from "@/server/services/contact.service";

interface ContactsTabProps {
  applicationId: string;
  companyName: string;
  roleTitle: string;
  linkedContacts: LinkedApplicationContact[];
  allContacts: ContactWithApplications[];
  templates: OutreachTemplateRecord[];
  userContext: Pick<OutreachVariables, "myName" | "myHeadline" | "linkedinUrl">;
  onContactsSummaryChange: (hasReferral: boolean, contactCount: number) => void;
}

function pickDefaultTemplateId(
  templates: OutreachTemplateRecord[],
  contact: LinkedApplicationContact | ContactWithApplications | null,
): string {
  if (templates.length === 0) return "";
  if (contact?.relationship === "REFERRAL") {
    const referralTpl = templates.find(
      (t) => t.category === "REFERRAL_REQUEST",
    );
    if (referralTpl) return referralTpl.id;
  }
  if (contact?.relationship === "RECRUITER") {
    const recruiterTpl = templates.find(
      (t) => t.category === "RECRUITER_OUTREACH",
    );
    if (recruiterTpl) return recruiterTpl.id;
  }
  return templates[0].id;
}

export function ContactsTab({
  applicationId,
  companyName,
  roleTitle,
  linkedContacts,
  allContacts,
  templates,
  userContext,
  onContactsSummaryChange,
}: ContactsTabProps) {
  const router = useRouter();

  const [contactsState, setContactsState] =
    useState<LinkedApplicationContact[]>(linkedContacts);
  const [syncedLinkedSource, setSyncedLinkedSource] =
    useState<LinkedApplicationContact[]>(linkedContacts);

  if (linkedContacts !== syncedLinkedSource) {
    setSyncedLinkedSource(linkedContacts);
    setContactsState(linkedContacts);
  }

  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [roleInProcess, setRoleInProcess] = useState("");
  const [linking, setLinking] = useState(false);

  const [showNewForm, setShowNewForm] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newCompanyName, setNewCompanyName] = useState(companyName);
  const [newJobTitle, setNewJobTitle] = useState("");
  const [newRelationship, setNewRelationship] =
    useState<ContactRelationship>("REFERRAL");
  const [newEmail, setNewEmail] = useState("");
  const [newLinkedinUrl, setNewLinkedinUrl] = useState("");
  const [newRoleInProcess, setNewRoleInProcess] = useState("");
  const [creatingAndLinking, setCreatingAndLinking] = useState(false);

  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [loggingOutreachId, setLoggingOutreachId] = useState<string | null>(
    null,
  );

  // Outreach Generator state
  const [generatorContactId, setGeneratorContactId] = useState<string>(
    () => linkedContacts[0]?.id ?? "",
  );
  const [generatorTemplateId, setGeneratorTemplateId] = useState<string>(() =>
    pickDefaultTemplateId(templates, linkedContacts[0] ?? null),
  );
  const [messageOverride, setMessageOverride] = useState<{
    key: string;
    body: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<"body" | "subject" | null>(null);

  const linkedIds = useMemo(
    () => new Set(contactsState.map((c) => c.id)),
    [contactsState],
  );

  const availableContacts = useMemo(() => {
    const normalizedCompany = companyName.trim().toLowerCase();
    return allContacts
      .filter((contact) => !linkedIds.has(contact.id))
      .sort((a, b) => {
        const aMatch = a.companyName.trim().toLowerCase() === normalizedCompany;
        const bMatch = b.companyName.trim().toLowerCase() === normalizedCompany;
        if (aMatch !== bMatch) return aMatch ? -1 : 1;
        return a.fullName.localeCompare(b.fullName);
      });
  }, [allContacts, companyName, linkedIds]);

  const generatorContactOptions = useMemo(() => {
    if (contactsState.length > 0) return contactsState;
    return allContacts;
  }, [allContacts, contactsState]);

  const effectiveGeneratorContact = useMemo(() => {
    if (generatorContactOptions.length === 0) return null;
    return (
      generatorContactOptions.find((c) => c.id === generatorContactId) ??
      generatorContactOptions[0]
    );
  }, [generatorContactId, generatorContactOptions]);

  const effectiveTemplate = useMemo(() => {
    if (templates.length === 0) return null;
    return (
      templates.find((t) => t.id === generatorTemplateId) ?? templates[0]
    );
  }, [generatorTemplateId, templates]);

  const templateVariables: OutreachVariables = useMemo(
    () => ({
      contactFirstName: extractFirstName(effectiveGeneratorContact?.fullName),
      contactFullName: effectiveGeneratorContact?.fullName ?? null,
      companyName,
      roleTitle,
      myName: userContext.myName,
      myHeadline: userContext.myHeadline,
      linkedinUrl: userContext.linkedinUrl,
    }),
    [companyName, effectiveGeneratorContact, roleTitle, userContext],
  );

  const renderedSubject = useMemo(() => {
    if (!effectiveTemplate?.subjectTemplate) return "";
    return renderOutreachTemplate(
      effectiveTemplate.subjectTemplate,
      templateVariables,
    );
  }, [effectiveTemplate, templateVariables]);

  const renderedBody = useMemo(() => {
    if (!effectiveTemplate) return "";
    return renderOutreachTemplate(
      effectiveTemplate.bodyTemplate,
      templateVariables,
    );
  }, [effectiveTemplate, templateVariables]);

  const generatorKey = `${effectiveGeneratorContact?.id ?? "none"}::${effectiveTemplate?.id ?? "none"}`;
  const displayedBody =
    messageOverride?.key === generatorKey
      ? messageOverride.body
      : renderedBody;

  function notifySummary(nextList: LinkedApplicationContact[]) {
    onContactsSummaryChange(
      nextList.some((c) => c.relationship === "REFERRAL"),
      nextList.length,
    );
  }

  async function handleLinkExisting() {
    if (!selectedExistingId) return;
    const picked = availableContacts.find((c) => c.id === selectedExistingId);
    setLinking(true);
    try {
      const trimmedRole =
        roleInProcess.trim() === "" ? null : roleInProcess.trim();
      const result = await linkContactToApplicationAction({
        applicationId,
        contactId: selectedExistingId,
        roleInProcess: trimmedRole,
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      if (picked) {
        const nextContact: LinkedApplicationContact = {
          id: picked.id,
          userId: picked.userId,
          fullName: picked.fullName,
          companyName: picked.companyName,
          jobTitle: picked.jobTitle,
          relationship: picked.relationship,
          email: picked.email,
          linkedinUrl: picked.linkedinUrl,
          lastContactedAt: picked.lastContactedAt,
          notes: picked.notes,
          createdAt: picked.createdAt,
          updatedAt: picked.updatedAt,
          roleInProcess: result.data.roleInProcess,
          linkedAt: result.data.linkedAt,
        };
        const nextList = [...contactsState, nextContact].sort((a, b) =>
          a.fullName.localeCompare(b.fullName),
        );
        setContactsState(nextList);
        notifySummary(nextList);
        setGeneratorContactId(nextContact.id);
        setGeneratorTemplateId(pickDefaultTemplateId(templates, nextContact));
        setMessageOverride(null);
      }

      setSelectedExistingId("");
      setRoleInProcess("");
      toast.success("Contact linked to application");
      router.refresh();
    } finally {
      setLinking(false);
    }
  }

  async function handleCreateAndLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = newFullName.trim();
    const trimmedCompany = newCompanyName.trim();
    if (!trimmedName || !trimmedCompany) {
      toast.error("Full name and company name are required.");
      return;
    }

    setCreatingAndLinking(true);
    try {
      const result = await createAndLinkContactAction({
        applicationId,
        fullName: trimmedName,
        companyName: trimmedCompany,
        jobTitle: newJobTitle.trim() === "" ? null : newJobTitle.trim(),
        relationship: newRelationship,
        email: newEmail.trim() === "" ? null : newEmail.trim(),
        linkedinUrl:
          newLinkedinUrl.trim() === "" ? null : newLinkedinUrl.trim(),
        roleInProcess:
          newRoleInProcess.trim() === "" ? null : newRoleInProcess.trim(),
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      const nextContact: LinkedApplicationContact = {
        ...result.data.contact,
        roleInProcess: result.data.link.roleInProcess,
        linkedAt: result.data.link.linkedAt,
      };
      const nextList = [...contactsState, nextContact].sort((a, b) =>
        a.fullName.localeCompare(b.fullName),
      );
      setContactsState(nextList);
      notifySummary(nextList);
      setGeneratorContactId(nextContact.id);
      setGeneratorTemplateId(pickDefaultTemplateId(templates, nextContact));
      setMessageOverride(null);

      setNewFullName("");
      setNewCompanyName(companyName);
      setNewJobTitle("");
      setNewEmail("");
      setNewLinkedinUrl("");
      setNewRoleInProcess("");
      setShowNewForm(false);
      toast.success(`Added and linked ${nextContact.fullName}`);
      router.refresh();
    } finally {
      setCreatingAndLinking(false);
    }
  }

  async function handleUnlink(contactId: string) {
    setUnlinkingId(contactId);
    try {
      const result = await unlinkContactFromApplicationAction({
        applicationId,
        contactId,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      const nextList = contactsState.filter((c) => c.id !== contactId);
      setContactsState(nextList);
      notifySummary(nextList);
      if (generatorContactId === contactId) {
        setGeneratorContactId(nextList[0]?.id ?? "");
      }
      toast.success("Contact unlinked from application");
      router.refresh();
    } finally {
      setUnlinkingId(null);
    }
  }

  async function handleLogOutreach(contact: LinkedApplicationContact) {
    setLoggingOutreachId(contact.id);
    try {
      const result = await markContactReachedOutAction(
        contact.id,
        applicationId,
      );
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setContactsState((prev) =>
        prev.map((item) =>
          item.id === contact.id
            ? {
                ...item,
                lastContactedAt: result.data.contact.lastContactedAt,
                updatedAt: result.data.contact.updatedAt,
              }
            : item,
        ),
      );
      toast.success(
        `Logged outreach to ${contact.fullName} and added timeline event`,
      );
      router.refresh();
    } finally {
      setLoggingOutreachId(null);
    }
  }

  async function handleCopyText(
    kind: "body" | "subject",
    value: string,
    label: string,
  ) {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      toast.success(`${label} copied to clipboard`);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === kind ? null : curr));
      }, 1800);
    } catch {
      toast.error("Clipboard copy is unavailable in this browser context");
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-medium">Link Contact</h3>
            <p className="text-xs text-muted-foreground">
              Attach a recruiter, hiring manager, or referral sponsor to {companyName}.
            </p>
          </div>
          <Button
            type="button"
            variant={showNewForm ? "outline" : "secondary"}
            size="sm"
            onClick={() => setShowNewForm((prev) => !prev)}
          >
            {showNewForm ? (
              <>Close New Contact Form</>
            ) : (
              <>
                <UserPlus className="size-3.5" />
                New Contact &amp; Link
              </>
            )}
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_180px_auto]">
          <Select
            value={selectedExistingId}
            onValueChange={setSelectedExistingId}
            disabled={availableContacts.length === 0 || linking}
          >
            <SelectTrigger
              aria-label="Select existing contact"
              className="bg-background"
            >
              <SelectValue
                placeholder={
                  availableContacts.length === 0
                    ? "All saved contacts are already linked"
                    : "Choose from Contacts CRM..."
                }
              />
            </SelectTrigger>
            <SelectContent>
              {availableContacts.map((contact) => (
                <SelectItem key={contact.id} value={contact.id}>
                  {contact.fullName} · {contact.companyName} (
                  {CONTACT_RELATIONSHIP_META[contact.relationship].label})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            value={roleInProcess}
            onChange={(e) => setRoleInProcess(e.target.value)}
            placeholder="Role (e.g. Referral)"
            aria-label="Role in process"
            maxLength={200}
            className="bg-background"
            disabled={availableContacts.length === 0 || linking}
          />

          <Button
            type="button"
            size="sm"
            onClick={() => void handleLinkExisting()}
            disabled={!selectedExistingId || linking}
          >
            {linking ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Link2 className="size-3.5" />
            )}
            Link Contact
          </Button>
        </div>

        {showNewForm ? (
          <form
            onSubmit={handleCreateAndLink}
            className="space-y-3 border-t pt-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="drawer-new-contact-name">
                  Full Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="drawer-new-contact-name"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="e.g. Samira Patel"
                  className="bg-background"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="drawer-new-contact-company">
                  Company <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="drawer-new-contact-company"
                  value={newCompanyName}
                  onChange={(e) => setNewCompanyName(e.target.value)}
                  className="bg-background"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="drawer-new-contact-relationship">
                  Relationship
                </Label>
                <Select
                  value={newRelationship}
                  onValueChange={(value) =>
                    setNewRelationship(value as ContactRelationship)
                  }
                >
                  <SelectTrigger
                    id="drawer-new-contact-relationship"
                    className="bg-background"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTACT_RELATIONSHIPS.map((rel) => (
                      <SelectItem key={rel} value={rel}>
                        {CONTACT_RELATIONSHIP_META[rel].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="drawer-new-contact-title">Job Title</Label>
                <Input
                  id="drawer-new-contact-title"
                  value={newJobTitle}
                  onChange={(e) => setNewJobTitle(e.target.value)}
                  placeholder="e.g. Staff Engineer"
                  className="bg-background"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="drawer-new-contact-email">Email</Label>
                <Input
                  id="drawer-new-contact-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="bg-background"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="drawer-new-contact-linkedin">
                  LinkedIn URL
                </Label>
                <Input
                  id="drawer-new-contact-linkedin"
                  type="url"
                  value={newLinkedinUrl}
                  onChange={(e) => setNewLinkedinUrl(e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                  className="bg-background"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="drawer-new-contact-role">
                  Role in Process (optional)
                </Label>
                <Input
                  id="drawer-new-contact-role"
                  value={newRoleInProcess}
                  onChange={(e) => setNewRoleInProcess(e.target.value)}
                  placeholder="e.g. Submitted internal referral"
                  className="bg-background"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowNewForm(false)}
                disabled={creatingAndLinking}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={creatingAndLinking}>
                {creatingAndLinking ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Plus className="size-3.5" />
                )}
                Create &amp; Link
              </Button>
            </div>
          </form>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-muted-foreground">
            Linked Contacts ({contactsState.length})
          </h3>
          <Link
            href="/contacts"
            className="text-xs font-medium text-primary hover:underline"
          >
            Manage all in Contacts →
          </Link>
        </div>

        {contactsState.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No contacts linked to this application yet.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {contactsState.map((contact) => {
              const relMeta = CONTACT_RELATIONSHIP_META[contact.relationship];
              const isLogging = loggingOutreachId === contact.id;
              const isUnlinking = unlinkingId === contact.id;

              return (
                <li
                  key={contact.id}
                  data-testid={`drawer-linked-contact-${contact.id}`}
                  className="flex flex-col gap-3 rounded-lg border bg-card p-3.5 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {contact.fullName}
                      </span>
                      <Badge variant="outline" className={relMeta.badgeClass}>
                        {relMeta.label}
                      </Badge>
                      {contact.roleInProcess ? (
                        <Badge variant="secondary" className="text-[11px]">
                          {contact.roleInProcess}
                        </Badge>
                      ) : null}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {contact.jobTitle
                        ? `${contact.jobTitle} · ${contact.companyName}`
                        : contact.companyName}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-muted-foreground">
                      {contact.email ? (
                        <a
                          href={`mailto:${contact.email}`}
                          className="inline-flex items-center gap-1 text-foreground/80 hover:text-primary hover:underline"
                        >
                          <Mail className="size-3" />
                          <span>{contact.email}</span>
                        </a>
                      ) : null}
                      {contact.linkedinUrl ? (
                        <a
                          href={contact.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-foreground/80 hover:text-primary hover:underline"
                        >
                          <ExternalLink className="size-3" />
                          <span>LinkedIn</span>
                        </a>
                      ) : null}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <CalendarClock className="size-3" />
                        {contact.lastContactedAt
                          ? `Last contacted ${formatEventDate(contact.lastContactedAt)}`
                          : "Not contacted yet"}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={isLogging || isUnlinking}
                      onClick={() => void handleLogOutreach(contact)}
                    >
                      {isLogging ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="size-3.5" />
                      )}
                      Log Outreach
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={isLogging || isUnlinking}
                      onClick={() => void handleUnlink(contact.id)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      {isUnlinking ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Unlink className="size-3.5" />
                      )}
                      Unlink
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section
        data-testid="outreach-generator-section"
        className="space-y-3 rounded-lg border bg-muted/20 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-medium">
              <MessageSquare className="size-4 text-primary" />
              Outreach Message Generator
            </h3>
            <p className="text-xs text-muted-foreground">
              Auto-fill any saved template with contact, role, and profile details for one-click copy.
            </p>
          </div>
          <Link
            href="/contacts"
            className="text-xs font-medium text-primary hover:underline"
          >
            Edit Templates →
          </Link>
        </div>

        {templates.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-background p-4 text-center text-xs text-muted-foreground">
            No outreach templates saved yet.{" "}
            <Link href="/contacts" className="font-medium text-primary underline">
              Create a template in Contacts
            </Link>{" "}
            to generate messages here.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="outreach-contact-select">Recipient</Label>
                <Select
                  value={effectiveGeneratorContact?.id ?? "none"}
                  onValueChange={(value) => {
                    setGeneratorContactId(value === "none" ? "" : value);
                    setMessageOverride(null);
                  }}
                >
                  <SelectTrigger
                    id="outreach-contact-select"
                    className="bg-background"
                  >
                    <SelectValue placeholder="Choose contact..." />
                  </SelectTrigger>
                  <SelectContent>
                    {generatorContactOptions.length === 0 ? (
                      <SelectItem value="none">
                        Generic greeting (Hi there)
                      </SelectItem>
                    ) : (
                      generatorContactOptions.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.fullName} (
                          {CONTACT_RELATIONSHIP_META[c.relationship].label})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="outreach-template-select">Template</Label>
                <Select
                  value={effectiveTemplate?.id ?? ""}
                  onValueChange={(value) => {
                    setGeneratorTemplateId(value);
                    setMessageOverride(null);
                  }}
                >
                  <SelectTrigger
                    id="outreach-template-select"
                    className="bg-background"
                  >
                    <SelectValue placeholder="Choose template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((tpl) => (
                      <SelectItem key={tpl.id} value={tpl.id}>
                        {tpl.name} ({OUTREACH_CATEGORY_META[tpl.category].label})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {renderedSubject ? (
              <div className="flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-xs">
                <div className="min-w-0 truncate">
                  <span className="font-medium text-muted-foreground">
                    Subject:{" "}
                  </span>
                  <span className="font-medium text-foreground">
                    {renderedSubject}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    void handleCopyText(
                      "subject",
                      renderedSubject,
                      "Email subject",
                    )
                  }
                >
                  {copiedKey === "subject" ? (
                    <Check className="size-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  Copy Subject
                </Button>
              </div>
            ) : null}

            <div className="space-y-2">
              <Textarea
                aria-label="Generated outreach message"
                rows={7}
                value={displayedBody}
                onChange={(e) =>
                  setMessageOverride({
                    key: generatorKey,
                    body: e.target.value,
                  })
                }
                className="bg-background text-xs leading-relaxed"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">
                  {effectiveGeneratorContact
                    ? `Personalized for ${effectiveGeneratorContact.fullName} · ${companyName}`
                    : `Using fallback greeting for ${companyName}`}
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={!displayedBody.trim()}
                  onClick={() =>
                    void handleCopyText(
                      "body",
                      displayedBody,
                      "Outreach message",
                    )
                  }
                >
                  {copiedKey === "body" ? (
                    <Check className="size-3.5" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copiedKey === "body" ? "Copied!" : "Copy Message"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
