import type {
  ContactRelationship,
  OutreachTemplateCategory,
} from "@/db/schema/contacts";

export const CONTACT_RELATIONSHIP_META: Record<
  ContactRelationship,
  { label: string; badgeClass: string }
> = {
  RECRUITER: {
    label: "Recruiter",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300",
  },
  HIRING_MANAGER: {
    label: "Hiring Manager",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
  },
  REFERRAL: {
    label: "Referral",
    badgeClass:
      "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/50 dark:text-purple-300",
  },
  PEER: {
    label: "Peer",
    badgeClass:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/50 dark:text-teal-300",
  },
  OTHER: {
    label: "Other",
    badgeClass:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
  },
};

export const OUTREACH_CATEGORY_META: Record<
  OutreachTemplateCategory,
  { label: string; badgeClass: string }
> = {
  REFERRAL_REQUEST: {
    label: "Referral Request",
    badgeClass:
      "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/50 dark:text-purple-300",
  },
  RECRUITER_OUTREACH: {
    label: "Recruiter Outreach",
    badgeClass:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300",
  },
  FOLLOW_UP: {
    label: "Follow-Up",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
  },
  THANK_YOU: {
    label: "Thank You",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
};
