import { describe, expect, it } from "vitest";
import {
  extractFirstName,
  renderOutreachTemplate,
} from "@/lib/templates/render-outreach";

describe("renderOutreachTemplate", () => {
  it("substitutes contact, application, and sender variables accurately", () => {
    const template =
      "Hi {{contactFirstName}} ({{contactFullName}}), I'm {{myName}}, a {{myHeadline}}, interested in {{roleTitle}} at {{companyName}}. LinkedIn: {{linkedinUrl}}";

    const rendered = renderOutreachTemplate(template, {
      contactFirstName: "Elena",
      contactFullName: "Elena Rostova",
      companyName: "Vercel",
      roleTitle: "Senior Full-Stack Engineer",
      myName: "Demo Candidate",
      myHeadline: "Senior Backend Engineer",
      linkedinUrl: "https://linkedin.com/in/demo-candidate",
    });

    expect(rendered).toBe(
      "Hi Elena (Elena Rostova), I'm Demo Candidate, a Senior Backend Engineer, interested in Senior Full-Stack Engineer at Vercel. LinkedIn: https://linkedin.com/in/demo-candidate",
    );
  });

  it("derives contactFirstName from contactFullName when contactFirstName is omitted", () => {
    const rendered = renderOutreachTemplate(
      "Hi {{contactFirstName}}, thanks for connecting!",
      {
        contactFullName: "  Marcus   Vance  ",
      },
    );

    expect(rendered).toBe("Hi Marcus, thanks for connecting!");
    expect(extractFirstName("  Marcus Vance  ")).toBe("Marcus");
    expect(extractFirstName("   ")).toBeNull();
  });

  it("applies graceful fallbacks when optional values are empty or missing", () => {
    const template =
      "Hi {{contactFirstName}}, I am a {{myHeadline}} exploring {{roleTitle}} at {{companyName}}.";

    const renderedFromEmpty = renderOutreachTemplate(template, {
      contactFirstName: "   ",
      contactFullName: "",
      myHeadline: null,
      companyName: undefined,
      roleTitle: " ",
    });

    expect(renderedFromEmpty).toBe(
      "Hi there, I am a Software Engineer exploring this role at your company.",
    );
  });

  it("leaves unknown and prototype-property tokens untouched as inert text", () => {
    const template =
      "Hi {{contactFirstName}}, {{constructor}} {{__proto__}} {{toString}} {{valueOf}} {{unknownToken}}";

    const rendered = renderOutreachTemplate(template, {
      contactFirstName: "Maya",
    });

    expect(rendered).toBe(
      "Hi Maya, {{constructor}} {{__proto__}} {{toString}} {{valueOf}} {{unknownToken}}",
    );
  });

  it("preserves dollar-sign patterns literally during replacement", () => {
    const rendered = renderOutreachTemplate(
      "Hi {{contactFirstName}}, targeting {{roleTitle}} at {{companyName}}.",
      {
        contactFirstName: "Sam $1",
        roleTitle: "Staff $& Engineer",
        companyName: "Acme $100B",
      },
    );

    expect(rendered).toBe(
      "Hi Sam $1, targeting Staff $& Engineer at Acme $100B.",
    );
  });
});
