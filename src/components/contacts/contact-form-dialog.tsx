"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  createContactAction,
  updateContactAction,
} from "@/app/(workspace)/contacts/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  type ContactRecord,
  type ContactRelationship,
} from "@/db/schema/contacts";
import { CONTACT_RELATIONSHIP_META } from "@/lib/contacts/constants";

interface ContactFormDialogProps {
  open: boolean;
  contact: ContactRecord | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (saved: ContactRecord, mode: "create" | "edit") => void;
}

function ContactFormBody({
  contact,
  onCancel,
  onSaved,
}: {
  contact: ContactRecord | null;
  onCancel: () => void;
  onSaved: (saved: ContactRecord, mode: "create" | "edit") => void;
}) {
  const isEditing = contact !== null;
  const [fullName, setFullName] = useState(contact?.fullName ?? "");
  const [companyName, setCompanyName] = useState(contact?.companyName ?? "");
  const [jobTitle, setJobTitle] = useState(contact?.jobTitle ?? "");
  const [relationship, setRelationship] = useState<ContactRelationship>(
    contact?.relationship ?? "RECRUITER",
  );
  const [email, setEmail] = useState(contact?.email ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(contact?.linkedinUrl ?? "");
  const [notes, setNotes] = useState(contact?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedCompany = companyName.trim();

    if (!trimmedName || !trimmedCompany) {
      toast.error("Full name and company name are required.");
      return;
    }

    const payload = {
      fullName: trimmedName,
      companyName: trimmedCompany,
      jobTitle: jobTitle.trim() === "" ? null : jobTitle.trim(),
      relationship,
      email: email.trim() === "" ? null : email.trim(),
      linkedinUrl: linkedinUrl.trim() === "" ? null : linkedinUrl.trim(),
      notes: notes.trim() === "" ? null : notes.trim(),
    };

    setSubmitting(true);
    try {
      const result = isEditing
        ? await updateContactAction(contact.id, payload)
        : await createContactAction(payload);

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success(
        isEditing
          ? `Updated ${result.data.fullName}`
          : `Added ${result.data.fullName} to Contacts`,
      );
      onSaved(result.data, isEditing ? "edit" : "create");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contact-full-name">
            Full Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="contact-full-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Maya Lin"
            maxLength={200}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contact-company-name">
            Company <span className="text-destructive">*</span>
          </Label>
          <Input
            id="contact-company-name"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g. Stripe"
            maxLength={200}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contact-job-title">Job Title</Label>
          <Input
            id="contact-job-title"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="e.g. Senior Technical Recruiter"
            maxLength={200}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contact-relationship">Relationship</Label>
          <Select
            value={relationship}
            onValueChange={(value) =>
              setRelationship(value as ContactRelationship)
            }
          >
            <SelectTrigger id="contact-relationship">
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

        <div className="space-y-1.5">
          <Label htmlFor="contact-email">Email</Label>
          <Input
            id="contact-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            maxLength={254}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contact-linkedin-url">LinkedIn URL</Label>
          <Input
            id="contact-linkedin-url"
            type="url"
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            placeholder="https://linkedin.com/in/..."
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="contact-notes">Interaction Notes</Label>
          <Textarea
            id="contact-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Where you met, shared context, referral instructions..."
            maxLength={5000}
          />
        </div>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
          {isEditing ? "Save Changes" : "Add Contact"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ContactFormDialog({
  open,
  contact,
  onOpenChange,
  onSaved,
}: ContactFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {contact ? `Edit ${contact.fullName}` : "Add New Contact"}
          </DialogTitle>
          <DialogDescription>
            Store recruiters, hiring managers, and referral sponsors to link across your job pipeline.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <ContactFormBody
            key={contact?.id ?? "new"}
            contact={contact}
            onCancel={() => onOpenChange(false)}
            onSaved={(saved, mode) => {
              onSaved(saved, mode);
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
