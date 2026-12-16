import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { StaffRole } from "@/generated/prisma/client";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearSession,
  isKidConfigured,
  kidServer,
  refreshSession,
  sessionEnded,
  writeSession,
} from "@/lib/kid";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";

export interface SessionStaff {
  id: string;
  sub?: string | null;
  kidNumber?: string | null;
  email: string | null;
  name: string;
  avatarUrl?: string | null;
  role: StaffRole;
  isDevBypass?: boolean;
}

const DEV_STAFF_FALLBACK: SessionStaff = {
  id: "dev-admin-stub",
  sub: null,
  kidNumber: null,
  email: "kheangsivechheng@gmail.com",
  name: "Sivchheng Kheang",
  avatarUrl: null,
  role: StaffRole.ADMIN,
  isDevBypass: true,
};

export function isDevAuthBypassEnabled(): boolean {
  if (isKidConfigured()) {
    return false;
  }
  return process.env.DEV_AUTH_BYPASS === "true";
}

export async function getCurrentStaff(): Promise<SessionStaff | null> {
  if (isDevAuthBypassEnabled()) {
    if (!isDatabaseConfigured()) {
      return DEV_STAFF_FALLBACK;
    }
    try {
      const activeStaff = await prisma.staffUser.findFirst({
        where: { active: true },
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      });
      if (activeStaff) {
        return {
          id: activeStaff.id,
          sub: activeStaff.kidSub,
          kidNumber: activeStaff.kidNumber,
          email: activeStaff.email,
          name: activeStaff.name,
          avatarUrl: activeStaff.avatarUrl,
          role: activeStaff.role,
          isDevBypass: true,
        };
      }

      const existingStaff =
        (await prisma.staffUser.findFirst({
          orderBy: [{ role: "asc" }, { createdAt: "asc" }],
        })) ??
        (await prisma.staffUser.create({
          data: {
            email: DEV_STAFF_FALLBACK.email,
            name: DEV_STAFF_FALLBACK.name,
            role: StaffRole.ADMIN,
            active: true,
          },
        }));

      return {
        id: existingStaff.id,
        sub: existingStaff.kidSub,
        kidNumber: existingStaff.kidNumber,
        email: existingStaff.email,
        name: existingStaff.name,
        avatarUrl: existingStaff.avatarUrl,
        role: existingStaff.role,
        isDevBypass: true,
      };
    } catch {
      return DEV_STAFF_FALLBACK;
    }
  }

  if (!isKidConfigured()) {
    return null;
  }

  const jar = await cookies();
  const token = jar.get(ACCESS_COOKIE)?.value;
  let claims = token
    ? await kidServer()
        .getUserInfo(token)
        .catch(() => null)
    : null;

  if (!claims?.sub) {
    const refresh = jar.get(REFRESH_COOKIE)?.value;
    if (!refresh) {
      return null;
    }
    try {
      const tokens = await refreshSession(refresh);
      claims =
        tokens.user ??
        (await kidServer()
          .getUserInfo(tokens.access_token)
          .catch(() => null));
      try {
        writeSession(jar, tokens);
      } catch {
        // Ignore when called inside Server Component render (proxy handles cookie writes).
      }
    } catch (err) {
      if (sessionEnded(err)) {
        try {
          clearSession(jar);
        } catch {
          // Ignore when called inside Server Component render.
        }
      }
      return null;
    }
  }

  if (!claims?.sub) {
    return null;
  }

  const staff = await prisma.staffUser.findUnique({
    where: { kidSub: claims.sub },
  });

  if (!staff || !staff.active || staff.role === StaffRole.USER) {
    return null;
  }

  return {
    id: staff.id,
    sub: staff.kidSub,
    kidNumber: staff.kidNumber,
    email: staff.email,
    name: staff.name,
    avatarUrl: staff.avatarUrl,
    role: staff.role,
  };
}

export async function requireStaffPage(
  allowedRoles?: StaffRole[],
): Promise<SessionStaff> {
  const staff = await getCurrentStaff();
  if (!staff) {
    redirect("/login");
  }
  if (allowedRoles && !allowedRoles.includes(staff.role)) {
    redirect("/");
  }
  return staff;
}

export async function requireStaffAction(
  allowedRoles?: StaffRole[],
): Promise<SessionStaff> {
  const staff = await getCurrentStaff();
  if (!staff) {
    throw new Error("Unauthorized: Please sign in.");
  }
  if (allowedRoles && !allowedRoles.includes(staff.role)) {
    throw new Error("Forbidden: Insufficient permissions.");
  }
  return staff;
}
