"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteContactAction,
  markContactReachedOutAction,
} from "@/app/(workspace)/contacts/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CONTACT_RELATIONSHIPS,
  type ContactRecord,
  type ContactRelationship,
} from "@/db/schema/contacts";
import { CONTACT_RELATIONSHIP_META } from "@/lib/contacts/constants";
import { formatEventDate } from "@/lib/workspace/constants";
import type { ContactWithApplications } from "@/server/services/contact.service";
import { ContactFormDialog } from "./contact-form-dialog";

interface ContactsDirectoryProps {
  contacts: ContactWithApplications[];
  onContactCreated: (contact: ContactRecord) => void;
  onContactUpdated: (contact: ContactRecord) => void;
  onContactDeleted: (contactId: string) => void;
}

export function ContactsDirectory({
  contacts,
  onContactCreated,
  onContactUpdated,
  onContactDeleted,
}: ContactsDirectoryProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [relationshipFilter, setRelationshipFilter] = useState<
    ContactRelationship | "ALL"
  >("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<ContactRecord | null>(
    null,
  );
  const [confirmDelete, setConfirmDelete] =
    useState<ContactWithApplications | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reachingOutId, setReachingOutId] = useState<string | null>(null);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contacts.filter((contact) => {
      if (
        relationshipFilter !== "ALL" &&
        contact.relationship !== relationshipFilter
      ) {
        return false;
      }
      if (q.length > 0) {
        const matchesName = contact.fullName.toLowerCase().includes(q);
        const matchesCompany = contact.companyName.toLowerCase().includes(q);
        const matchesTitle = (contact.jobTitle ?? "").toLowerCase().includes(q);
        const matchesEmail = (contact.email ?? "").toLowerCase().includes(q);
        if (!matchesName && !matchesCompany && !matchesTitle && !matchesEmail) {
          return false;
        }
      }
      return true;
    });
  }, [contacts, relationshipFilter, searchQuery]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || relationshipFilter !== "ALL";

  function clearFilters() {
    setSearchQuery("");
    setRelationshipFilter("ALL");
  }

  function openCreateDialog() {
    setEditingContact(null);
    setDialogOpen(true);
  }

  function openEditDialog(contact: ContactRecord) {
    setEditingContact(contact);
    setDialogOpen(true);
  }

  async function handleMarkReachedOut(contact: ContactWithApplications) {
    setReachingOutId(contact.id);
    try {
      const result = await markContactReachedOutAction(contact.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onContactUpdated(result.data.contact);
      toast.success(`Logged outreach to ${contact.fullName}`);
    } finally {
      setReachingOutId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const result = await deleteContactAction(confirmDelete.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      const deletedName = confirmDelete.fullName;
      const deletedId = confirmDelete.id;
      setConfirmDelete(null);
      onContactDeleted(deletedId);
      toast.success(`Removed ${deletedName} from Contacts`);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-2xs md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, company, title, or email..."
              aria-label="Search contacts"
              className="pl-8"
            />
          </div>

          <Select
            value={relationshipFilter}
            onValueChange={(value) =>
              setRelationshipFilter(value as ContactRelationship | "ALL")
            }
          >
            <SelectTrigger
              aria-label="Filter by relationship"
              className="w-[180px]"
            >
              <SelectValue placeholder="All relationships" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All relationships</SelectItem>
              {CONTACT_RELATIONSHIPS.map((rel) => (
                <SelectItem key={rel} value={rel}>
                  {CONTACT_RELATIONSHIP_META[rel].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
              Clear filters
            </Button>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 md:justify-end">
          <p className="text-xs text-muted-foreground">
            Showing{" "}
            <strong className="font-medium text-foreground">
              {filteredContacts.length}
            </strong>{" "}
            of{" "}
            <strong className="font-medium text-foreground">
              {contacts.length}
            </strong>
          </p>
          <Button type="button" size="sm" onClick={openCreateDialog}>
            <Plus className="size-4" />
            Add Contact
          </Button>
        </div>
      </div>

      {contacts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
          <Users className="mb-3 size-8 text-muted-foreground/70" />
          <h2 className="text-base font-semibold">No contacts saved yet</h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Track recruiters, hiring managers, and employee referrals here, then link them to applications for one-click outreach.
          </p>
          <Button type="button" className="mt-4" onClick={openCreateDialog}>
            <Plus className="size-4" />
            Add Your First Contact
          </Button>
        </div>
      ) : filteredContacts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-12 text-center">
          <h2 className="text-base font-semibold">No matching contacts</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Try clearing your search query or relationship filter.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={clearFilters}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          {filteredContacts.map((contact) => {
            const relMeta = CONTACT_RELATIONSHIP_META[contact.relationship];
            const isLogging = reachingOutId === contact.id;

            return (
              <article
                key={contact.id}
                data-testid={`contact-card-${contact.id}`}
                className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 shadow-2xs transition-colors hover:border-foreground/20"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-semibold text-foreground">
                          {contact.fullName}
                        </h3>
                        <Badge variant="outline" className={relMeta.badgeClass}>
                          {relMeta.label}
                        </Badge>
                      </div>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Building2 className="size-3.5 shrink-0" />
                        <span className="font-medium text-foreground/90">
                          {contact.companyName}
                        </span>
                        {contact.jobTitle ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{contact.jobTitle}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Edit ${contact.fullName}`}
                        onClick={() => openEditDialog(contact)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Delete ${contact.fullName}`}
                        onClick={() => setConfirmDelete(contact)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {contact.email ? (
                      <a
                        href={`mailto:${contact.email}`}
                        className="inline-flex items-center gap-1 text-foreground/80 underline-offset-2 hover:text-primary hover:underline"
                      >
                        <Mail className="size-3.5" />
                        <span>{contact.email}</span>
                      </a>
                    ) : null}

                    {contact.linkedinUrl ? (
                      <a
                        href={contact.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-foreground/80 underline-offset-2 hover:text-primary hover:underline"
                      >
                        <ExternalLink className="size-3.5" />
                        <span>LinkedIn</span>
                      </a>
                    ) : null}

                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <CalendarClock className="size-3.5" />
                      {contact.lastContactedAt
                        ? `Last contacted ${formatEventDate(contact.lastContactedAt)}`
                        : "Not contacted yet"}
                    </span>
                  </div>

                  {contact.notes ? (
                    <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {contact.notes}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {contact.linkedApplications.length === 0 ? (
                      <span className="text-[11px] text-muted-foreground">
                        No linked applications
                      </span>
                    ) : (
                      contact.linkedApplications.map((app) => (
                        <Link
                          key={app.id}
                          href={`/?appId=${app.id}`}
                          className="inline-flex items-center gap-1 rounded-md border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
                          title={
                            app.roleInProcess
                              ? `${app.companyName} — ${app.roleTitle} (${app.roleInProcess})`
                              : `${app.companyName} — ${app.roleTitle}`
                          }
                        >
                          <Briefcase className="size-3 text-muted-foreground" />
                          <span className="max-w-[160px] truncate">
                            {app.companyName} · {app.roleTitle}
                          </span>
                        </Link>
                      ))
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={isLogging}
                    onClick={() => void handleMarkReachedOut(contact)}
                  >
                    {isLogging ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="size-3.5" />
                    )}
                    Reached Out
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ContactFormDialog
        open={dialogOpen}
        contact={editingContact}
        onOpenChange={setDialogOpen}
        onSaved={(saved, mode) => {
          if (mode === "create") {
            onContactCreated(saved);
          } else {
            onContactUpdated(saved);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Delete contact?"
        description={
          confirmDelete
            ? confirmDelete.linkedApplicationCount > 0
              ? `"${confirmDelete.fullName}" is linked to ${confirmDelete.linkedApplicationCount} ${confirmDelete.linkedApplicationCount === 1 ? "application" : "applications"}. Deleting this contact will unlink them everywhere.`
              : `This will permanently delete "${confirmDelete.fullName}" from your Contacts CRM.`
            : "This action cannot be undone."
        }
        confirmLabel="Delete Contact"
        pending={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
