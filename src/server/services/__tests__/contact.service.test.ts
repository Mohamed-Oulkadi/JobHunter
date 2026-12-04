import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { contacts } from "@/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  createAndLinkContact,
  createApplication,
  createContact,
  createTemplate,
  deleteContact,
  deleteTemplate,
  getApplicationById,
  linkContactToApplication,
  listApplications,
  listContacts,
  listEvents,
  listTemplates,
  markContactReachedOut,
  unlinkContactFromApplication,
  updateContact,
  updateTemplate,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

describe("Contacts CRM & Outreach Template Service", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("enforces strict cross-tenant isolation on contacts, templates, and application links", async () => {
    const userA = await createTestUser("crm-user-a");
    const userB = await createTestUser("crm-user-b");

    const appA = await createApplication(userA, {
      companyName: "Stripe",
      roleTitle: "Backend Engineer",
      status: "SAVED",
    });
    const appB = await createApplication(userB, {
      companyName: "Figma",
      roleTitle: "Systems Engineer",
      status: "APPLIED",
    });

    const contactA = await createContact(userA, {
      fullName: "Maya Lin",
      companyName: "Stripe",
      relationship: "RECRUITER",
    });
    const contactB = await createContact(userB, {
      fullName: "Devon Brooks",
      companyName: "Figma",
      relationship: "REFERRAL",
    });

    const templateB = await createTemplate(userB, {
      name: "User B Secret Template",
      category: "REFERRAL_REQUEST",
      bodyTemplate: "Hi {{contactFirstName}}",
    });

    // User A cannot see User B's contacts or templates
    expect((await listContacts(userA)).map((c) => c.id)).toEqual([contactA.id]);
    expect(await listTemplates(userA)).toEqual([]);

    // User A cannot update, delete, or log outreach on User B's contact/template
    await expect(
      updateContact(userA, contactB.id, { notes: "Tampered" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteContact(userA, contactB.id)).rejects.toThrow(
      NotFoundError,
    );
    await expect(
      markContactReachedOut(userA, contactB.id),
    ).rejects.toThrow(NotFoundError);
    await expect(
      updateTemplate(userA, templateB.id, { name: "Tampered" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteTemplate(userA, templateB.id)).rejects.toThrow(
      NotFoundError,
    );

    // Cross-tenant linking checks:
    // 1. User A cannot link User B's contact to User A's application
    await expect(
      linkContactToApplication(userA, appA.id, contactB.id, "Referral"),
    ).rejects.toThrow(NotFoundError);

    // 2. User A cannot link User A's contact to User B's application
    await expect(
      linkContactToApplication(userA, appB.id, contactA.id, "Recruiter"),
    ).rejects.toThrow(NotFoundError);

    // 3. User A cannot createAndLinkContact targeting User B's application (and contact must roll back)
    await expect(
      createAndLinkContact(userA, {
        applicationId: appB.id,
        fullName: "Orphan Test",
        companyName: "Figma",
        relationship: "PEER",
      }),
    ).rejects.toThrow(NotFoundError);
    const contactsAfterRollback = await listContacts(userA);
    expect(contactsAfterRollback).toHaveLength(1);

    // 4. User B links their own contact; User A cannot unlink it
    await linkContactToApplication(userB, appB.id, contactB.id, "Referral");
    await expect(
      unlinkContactFromApplication(userA, appB.id, contactB.id),
    ).rejects.toThrow(NotFoundError);

    const detailB = await getApplicationById(userB, appB.id);
    expect(detailB?.contacts).toHaveLength(1);
    expect(detailB?.hasReferral).toBe(true);
  });

  it("atomically updates lastContactedAt and logs a FOLLOW_UP timeline event in markContactReachedOut", async () => {
    const userA = await createTestUser("crm-atomic-a");
    const userB = await createTestUser("crm-atomic-b");

    const appA = await createApplication(userA, {
      companyName: "Datadog",
      roleTitle: "Distributed Query Engineer",
      status: "SCREENING",
    });
    const appB = await createApplication(userB, {
      companyName: "Secret Corp",
      roleTitle: "Staff Engineer",
      status: "SAVED",
    });

    const contactA = await createContact(userA, {
      fullName: "Marcus Vance",
      companyName: "Datadog",
      jobTitle: "Staff Engineer",
      relationship: "REFERRAL",
    });

    expect(contactA.lastContactedAt).toBeNull();

    // Cross-tenant applicationId must throw and roll back lastContactedAt update
    await expect(
      markContactReachedOut(userA, contactA.id, appB.id),
    ).rejects.toThrow(NotFoundError);

    const [unmodifiedContact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, contactA.id))
      .limit(1);
    expect(unmodifiedContact.lastContactedAt).toBeNull();

    // Valid call with owned applicationId updates lastContactedAt and inserts event together
    const result = await markContactReachedOut(userA, contactA.id, appA.id, {
      note: "Sent warm referral check-in on LinkedIn.",
    });

    expect(result.contact.lastContactedAt).toBeInstanceOf(Date);
    expect(result.event).not.toBeNull();
    expect(result.event?.eventType).toBe("FOLLOW_UP");
    expect(result.event?.title).toBe("Outreach to Marcus Vance");
    expect(result.event?.details).toBe(
      "Sent warm referral check-in on LinkedIn.",
    );

    const events = await listEvents(userA, appA.id);
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe(result.event?.id);

    // Calling without applicationId updates lastContactedAt without creating a new event
    const secondOutreach = await markContactReachedOut(userA, contactA.id);
    expect(secondOutreach.event).toBeNull();
    expect(secondOutreach.contact.lastContactedAt!.getTime()).toBeGreaterThanOrEqual(
      result.contact.lastContactedAt!.getTime(),
    );
    expect(await listEvents(userA, appA.id)).toHaveLength(1);
  });

  it("supports contact filtering, batched linked summaries, and single-query hasReferral/contactCount projection", async () => {
    const userId = await createTestUser("crm-agg");

    const stripeApp = await createApplication(userId, {
      companyName: "Stripe",
      roleTitle: "Senior Backend Engineer",
      status: "APPLIED",
    });
    const linearApp = await createApplication(userId, {
      companyName: "Linear",
      roleTitle: "Product Engineer",
      status: "SAVED",
    });

    const recruiter = await createContact(userId, {
      fullName: "Maya Lin",
      companyName: "Stripe",
      jobTitle: "Technical Recruiter",
      relationship: "RECRUITER",
      email: "maya@stripe.com",
    });
    const referral = await createContact(userId, {
      fullName: "Alex Rivera",
      companyName: "Stripe",
      jobTitle: "Staff Engineer",
      relationship: "REFERRAL",
    });
    await createContact(userId, {
      fullName: "Jordan Lee",
      companyName: "Linear",
      jobTitle: "Engineering Manager",
      relationship: "HIRING_MANAGER",
    });

    // Initially zero contacts & no referrals
    const initialApps = await listApplications(userId);
    expect(
      initialApps.map((a) => ({
        id: a.id,
        hasReferral: a.hasReferral,
        contactCount: a.contactCount,
      })),
    ).toEqual(
      expect.arrayContaining([
        { id: stripeApp.id, hasReferral: false, contactCount: 0 },
        { id: linearApp.id, hasReferral: false, contactCount: 0 },
      ]),
    );

    // Link only a recruiter -> contactCount = 1, hasReferral = false
    await linkContactToApplication(
      userId,
      stripeApp.id,
      recruiter.id,
      "Initial recruiter screen",
    );
    const afterRecruiter = await listApplications(userId);
    const stripeWithRecruiter = afterRecruiter.find((a) => a.id === stripeApp.id);
    expect(stripeWithRecruiter?.contactCount).toBe(1);
    expect(stripeWithRecruiter?.hasReferral).toBe(false);

    // Link a referral too -> contactCount = 2, hasReferral = true (no duplicate app rows)
    await linkContactToApplication(
      userId,
      stripeApp.id,
      referral.id,
      "Employee referral",
    );
    const afterReferral = await listApplications(userId);
    expect(afterReferral).toHaveLength(2);
    const stripeWithReferral = afterReferral.find((a) => a.id === stripeApp.id);
    expect(stripeWithReferral?.contactCount).toBe(2);
    expect(stripeWithReferral?.hasReferral).toBe(true);

    // getApplicationById returns full linked contact details
    const detail = await getApplicationById(userId, stripeApp.id);
    expect(detail?.hasReferral).toBe(true);
    expect(detail?.contactCount).toBe(2);
    expect(detail?.contacts.map((c) => c.fullName)).toEqual([
      "Alex Rivera",
      "Maya Lin",
    ]);

    // Unlink referral -> hasReferral flips back to false, contactCount = 1
    await unlinkContactFromApplication(userId, stripeApp.id, referral.id);
    const afterUnlink = await listApplications(userId);
    const stripeAfterUnlink = afterUnlink.find((a) => a.id === stripeApp.id);
    expect(stripeAfterUnlink?.contactCount).toBe(1);
    expect(stripeAfterUnlink?.hasReferral).toBe(false);

    // Filter contacts by q, relationship, and companyName
    const onlyReferrals = await listContacts(userId, {
      relationship: "REFERRAL",
    });
    expect(onlyReferrals.map((c) => c.id)).toEqual([referral.id]);

    const searchMaya = await listContacts(userId, { q: "maya@stripe" });
    expect(searchMaya).toHaveLength(1);
    expect(searchMaya[0].linkedApplicationCount).toBe(1);
    expect(searchMaya[0].linkedApplications[0].companyName).toBe("Stripe");

    const linearOnly = await listContacts(userId, { companyName: "Linear" });
    expect(linearOnly.map((c) => c.fullName)).toEqual(["Jordan Lee"]);
  });

  it("manages outreach template CRUD and rejects invalid inputs", async () => {
    const userId = await createTestUser("crm-templates");

    await expect(
      createContact(userId, {
        fullName: "Invalid Email",
        companyName: "TestCo",
        email: "not-an-email",
      }),
    ).rejects.toThrow(ValidationError);

    const created = await createTemplate(userId, {
      name: "Warm Referral",
      category: "REFERRAL_REQUEST",
      subjectTemplate: "Referral for {{roleTitle}}",
      bodyTemplate: "Hi {{contactFirstName}}, checking in on {{companyName}}.",
    });

    expect(created.name).toBe("Warm Referral");
    expect(created.category).toBe("REFERRAL_REQUEST");

    const updated = await updateTemplate(userId, created.id, {
      name: "Warm Referral v2",
      subjectTemplate: "",
    });
    expect(updated.name).toBe("Warm Referral v2");
    expect(updated.subjectTemplate).toBeNull();

    const listed = await listTemplates(userId);
    expect(listed).toHaveLength(1);

    await deleteTemplate(userId, created.id);
    expect(await listTemplates(userId)).toEqual([]);
  });
});
