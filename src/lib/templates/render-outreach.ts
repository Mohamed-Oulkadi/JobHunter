export const OUTREACH_TEMPLATE_VARIABLE_KEYS = [
  "contactFirstName",
  "contactFullName",
  "companyName",
  "roleTitle",
  "myName",
  "myHeadline",
  "linkedinUrl",
] as const;

export type OutreachVariableKey =
  (typeof OUTREACH_TEMPLATE_VARIABLE_KEYS)[number];

export interface OutreachVariables {
  contactFirstName?: string | null;
  contactFullName?: string | null;
  companyName?: string | null;
  roleTitle?: string | null;
  myName?: string | null;
  myHeadline?: string | null;
  linkedinUrl?: string | null;
}

export interface OutreachVariableChip {
  key: OutreachVariableKey;
  placeholder: `{{${OutreachVariableKey}}}`;
  label: string;
}

export const OUTREACH_VARIABLE_CHIPS: readonly OutreachVariableChip[] = [
  {
    key: "contactFirstName",
    placeholder: "{{contactFirstName}}",
    label: "Contact First Name",
  },
  {
    key: "contactFullName",
    placeholder: "{{contactFullName}}",
    label: "Contact Full Name",
  },
  {
    key: "companyName",
    placeholder: "{{companyName}}",
    label: "Company Name",
  },
  {
    key: "roleTitle",
    placeholder: "{{roleTitle}}",
    label: "Role Title",
  },
  {
    key: "myName",
    placeholder: "{{myName}}",
    label: "My Name",
  },
  {
    key: "myHeadline",
    placeholder: "{{myHeadline}}",
    label: "My Headline",
  },
  {
    key: "linkedinUrl",
    placeholder: "{{linkedinUrl}}",
    label: "LinkedIn URL",
  },
] as const;

const PLACEHOLDER_PATTERN = /\{\{([a-zA-Z0-9_]+)\}\}/g;

function normalizeOptionalString(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Extracts the first whitespace-delimited token from a contact's full name.
 */
export function extractFirstName(fullName?: string | null): string | null {
  const normalized = normalizeOptionalString(fullName);
  if (!normalized) return null;
  const [first] = normalized.split(/\s+/);
  return first || null;
}

/**
 * Safely renders an outreach template by replacing only whitelisted `{{variableName}}`
 * placeholders via an explicit Map lookup. Unknown or prototype-like tokens such as
 * `{{constructor}}` are left untouched as inert text.
 */
export function renderOutreachTemplate(
  template: string,
  variables: OutreachVariables = {},
): string {
  const fullName = normalizeOptionalString(variables.contactFullName);
  const explicitFirstName = normalizeOptionalString(variables.contactFirstName);
  const derivedFirstName = explicitFirstName ?? extractFirstName(fullName);

  const resolvedVariables = new Map<string, string>([
    ["contactFirstName", derivedFirstName ?? "there"],
    ["contactFullName", fullName ?? explicitFirstName ?? "there"],
    [
      "companyName",
      normalizeOptionalString(variables.companyName) ?? "your company",
    ],
    ["roleTitle", normalizeOptionalString(variables.roleTitle) ?? "this role"],
    ["myName", normalizeOptionalString(variables.myName) ?? ""],
    [
      "myHeadline",
      normalizeOptionalString(variables.myHeadline) ?? "Software Engineer",
    ],
    ["linkedinUrl", normalizeOptionalString(variables.linkedinUrl) ?? ""],
  ]);

  return template.replace(PLACEHOLDER_PATTERN, (fullMatch, key: string) => {
    const replacement = resolvedVariables.get(key);
    return replacement !== undefined ? replacement : fullMatch;
  });
}
