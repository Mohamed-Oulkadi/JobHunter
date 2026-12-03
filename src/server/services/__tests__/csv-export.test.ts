import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { formatCsvCell, neutralizeCsvFormula, serializeApplicationsToCsv } from "@/lib/csv";
import {
  attachDocumentToApplication,
  createApplication,
  getApplicationsForCsvExport,
  uploadDocument,
} from "@/server/services";
import {
  cleanupTestStorage,
  cleanupTestUsers,
  createTestStorage,
  createTestUser,
  createValidPdfBuffer,
} from "./test-helpers";

describe("CSV Serialization & Export Integration", () => {
  afterEach(async () => {
    await cleanupTestUsers();
    await cleanupTestStorage();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("neutralizes formula injection prefixes and escapes RFC 4180 delimiters", () => {
    expect(neutralizeCsvFormula("=CMD()")).toBe("'=CMD()");
    expect(neutralizeCsvFormula("+1+1")).toBe("'+1+1");
    expect(neutralizeCsvFormula("-2+3")).toBe("'-2+3");
    expect(neutralizeCsvFormula("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(neutralizeCsvFormula("Acme Corp")).toBe("Acme Corp");

    expect(formatCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    expect(formatCsvCell("=IMPORTXML(\"https://evil.com\")")).toBe(
      `"'=IMPORTXML(""https://evil.com"")"`,
    );
    expect(formatCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
  });

  it("exports user-scoped filtered applications with linked document labels and showClosed filtering", async () => {
    const userA = await createTestUser("csv-user-a");
    const userB = await createTestUser("csv-user-b");
    const storage = createTestStorage();

    const activeApp = await createApplication(userA, {
      companyName: "=EvilCorp, Inc.",
      roleTitle: 'Staff "Platform" Engineer',
      status: "APPLIED",
      workMode: "REMOTE",
      location: "San Francisco, CA",
      salaryMin: 180000,
      salaryMax: 220000,
      currency: "USD",
      priorityRating: 5,
      notes: "Round 1\nComplete",
    });

    await createApplication(userA, {
      companyName: "Closed Co",
      roleTitle: "Engineer",
      status: "REJECTED",
      workMode: "ONSITE",
      priorityRating: 2,
    });

    await createApplication(userB, {
      companyName: "Tenant B Co",
      roleTitle: "Secret Role",
      status: "OFFER",
      priorityRating: 5,
    });

    const doc = await uploadDocument(
      userA,
      { label: "Backend CV 2026", docType: "RESUME", language: "EN" },
      {
        originalFileName: "cv.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer("Resume content"),
      },
      { storage },
    );

    await attachDocumentToApplication(userA, {
      applicationId: activeApp.id,
      documentId: doc.id,
    });

    const activeOnlyRows = await getApplicationsForCsvExport(userA, {
      showClosed: false,
    });
    expect(activeOnlyRows).toHaveLength(1);
    expect(activeOnlyRows[0].companyName).toBe("=EvilCorp, Inc.");
    expect(activeOnlyRows[0].linkedDocuments).toEqual(["Backend CV 2026"]);

    const allRows = await getApplicationsForCsvExport(userA, {
      showClosed: true,
    });
    expect(allRows).toHaveLength(2);
    expect(allRows.some((row) => row.companyName === "Tenant B Co")).toBe(false);

    const csv = serializeApplicationsToCsv(activeOnlyRows);
    expect(csv).toContain("\"'=EvilCorp, Inc.\"");
    expect(csv).toContain('"Staff ""Platform"" Engineer"');
    expect(csv).toContain("Backend CV 2026");
    expect(csv).not.toContain("Tenant B Co");
  });
});
