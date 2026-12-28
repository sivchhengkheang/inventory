import { afterEach, describe, expect, it, vi } from "vitest";
import { StaffRole } from "@/generated/prisma/client";

vi.mock("@/lib/prisma", () => ({
  isDatabaseConfigured: () => false,
  prisma: {},
}));

vi.mock("@/lib/kid", () => ({
  ACCESS_COOKIE: "kid_access",
  REFRESH_COOKIE: "kid_refresh",
  clearSession: vi.fn(),
  isKidConfigured: () => false,
  kidServer: vi.fn(),
  refreshSession: vi.fn(),
  sessionEnded: vi.fn(),
  writeSession: vi.fn(),
}));

import { isTeamOwner, isTeamOwnerEmail } from "@/lib/auth";

const originalTeamOwnerEmails = process.env.TEAM_OWNER_EMAILS;
const originalOwnerEmail = process.env.OWNER_EMAIL;

afterEach(() => {
  if (originalTeamOwnerEmails === undefined) {
    delete process.env.TEAM_OWNER_EMAILS;
  } else {
    process.env.TEAM_OWNER_EMAILS = originalTeamOwnerEmails;
  }
  if (originalOwnerEmail === undefined) {
    delete process.env.OWNER_EMAIL;
  } else {
    process.env.OWNER_EMAIL = originalOwnerEmail;
  }
});

describe("team owner authorization", () => {
  it("defaults to kheangsivechheng@gmail.com case-insensitively", () => {
    delete process.env.TEAM_OWNER_EMAILS;
    delete process.env.OWNER_EMAIL;

    expect(isTeamOwnerEmail("kheangsivechheng@gmail.com")).toBe(true);
    expect(isTeamOwnerEmail("  KHEANGSIVECHHENG@GMAIL.COM  ")).toBe(true);
    expect(isTeamOwnerEmail("other@gmail.com")).toBe(false);
    expect(isTeamOwnerEmail(null)).toBe(false);
  });

  it("requires both ADMIN role and owner email", () => {
    delete process.env.TEAM_OWNER_EMAILS;
    delete process.env.OWNER_EMAIL;

    expect(
      isTeamOwner({ role: StaffRole.ADMIN, email: "kheangsivechheng@gmail.com" }),
    ).toBe(true);
    expect(
      isTeamOwner({ role: StaffRole.ADMIN, email: "other-admin@gmail.com" }),
    ).toBe(false);
    expect(
      isTeamOwner({ role: StaffRole.MANAGER, email: "kheangsivechheng@gmail.com" }),
    ).toBe(false);
    expect(
      isTeamOwner({ role: StaffRole.TECHNICIAN, email: "kheangsivechheng@gmail.com" }),
    ).toBe(false);
    expect(isTeamOwner(null)).toBe(false);
  });

  it("supports comma-separated TEAM_OWNER_EMAILS override", () => {
    process.env.TEAM_OWNER_EMAILS = "owner1@koompi.com, owner2@koompi.com";

    expect(isTeamOwnerEmail("owner1@koompi.com")).toBe(true);
    expect(isTeamOwnerEmail("OWNER2@KOOMPI.COM")).toBe(true);
    expect(isTeamOwnerEmail("kheangsivechheng@gmail.com")).toBe(false);
  });
});
