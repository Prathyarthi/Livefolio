import { describe, expect, test } from "bun:test";
import {
  companyProfilePublishError,
  getCompanyProfileGaps,
  isCompanyProfileComplete,
} from "./company-profile";

const completeOrg = {
  name: "Acme",
  email: "hello@acme.com",
  phone: "+91 9900856780",
  websiteUrl: "https://acme.com",
  address: "123 Market St",
  description: "<p>We build hiring tools.</p>",
  industry: "Technology",
  productsServices: "Livefolio for hiring teams",
  socialLinks: [{ platform: "LinkedIn", url: "https://linkedin.com/company/acme" }],
};

describe("company profile publish requirements", () => {
  test("reports missing fields from the full company profile", () => {
    expect(
      getCompanyProfileGaps({
        name: "Acme",
        description: "",
        websiteUrl: null,
        address: "<p></p>",
        email: null,
        phone: "",
        industry: null,
        productsServices: null,
        socialLinks: [],
      }),
    ).toEqual([
      "email",
      "phone",
      "websiteUrl",
      "address",
      "description",
      "industry",
      "productsServices",
      "socialLinks",
    ]);
  });

  test("requires at least one complete social link", () => {
    expect(
      isCompanyProfileComplete({
        ...completeOrg,
        socialLinks: [{ platform: "LinkedIn", url: "" }],
      }),
    ).toBe(false);
  });

  test("passes when all required fields have text", () => {
    expect(isCompanyProfileComplete(completeOrg)).toBe(true);
    expect(companyProfilePublishError(completeOrg)).toBeNull();
  });

  test("builds a publish error message", () => {
    expect(
      companyProfilePublishError({
        ...completeOrg,
        email: null,
        industry: "",
      }),
    ).toBe(
      "Add Company email, and Industry in company settings before publishing a job.",
    );
  });
});
