import type { ApplicationCsvRow } from "@/server/services/application.service";

const FORMULA_INJECTION_PREFIX_REGEX = /^[=+\-@\t\r]/;
const CSV_NEEDS_QUOTES_REGEX = /[",\r\n]/;

/**
 * Neutralizes spreadsheet formula injection on string cells starting with =, +, -, @, tab, or CR.
 */
export function neutralizeCsvFormula(value: string): string {
  if (FORMULA_INJECTION_PREFIX_REGEX.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Formats a single cell according to RFC 4180 with CSV formula injection protection for strings.
 */
export function formatCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }

  const rawText = typeof value === "string" ? neutralizeCsvFormula(value) : String(value);

  if (!CSV_NEEDS_QUOTES_REGEX.test(rawText)) {
    return rawText;
  }

  return `"${rawText.replace(/"/g, '""')}"`;
}

export const APPLICATION_CSV_HEADERS = [
  "ID",
  "Company Name",
  "Role Title",
  "Status",
  "Work Mode",
  "Location",
  "Salary Min",
  "Salary Max",
  "Currency",
  "Priority Rating",
  "Applied Date",
  "Next Follow-Up Date",
  "Job URL",
  "Linked Documents",
  "Notes",
  "Created At",
  "Updated At",
] as const;

/**
 * Serializes exported job application rows into an RFC 4180 compliant CSV string.
 */
export function serializeApplicationsToCsv(rows: ApplicationCsvRow[]): string {
  const lines: string[] = [
    APPLICATION_CSV_HEADERS.map((header) => formatCsvCell(header)).join(","),
  ];

  for (const row of rows) {
    const cells = [
      row.id,
      row.companyName,
      row.roleTitle,
      row.status,
      row.workMode,
      row.location,
      row.salaryMin,
      row.salaryMax,
      row.currency,
      row.priorityRating,
      row.appliedDate,
      row.nextFollowUpDate,
      row.jobUrl,
      row.linkedDocuments.join("; "),
      row.notes,
      row.createdAt,
      row.updatedAt,
    ];
    lines.push(cells.map((cell) => formatCsvCell(cell)).join(","));
  }

  return lines.join("\r\n");
}
