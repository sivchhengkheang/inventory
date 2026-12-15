import { redirect } from "next/navigation";
import { StaffRole } from "@/generated/prisma/client";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";
import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

export interface SessionStaff {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  isDevBypass?: boolean;
}

const DEV_STAFF_FALLBACK: SessionStaff = {
  id: "dev-admin-stub",
  email: "kheangsivechheng@gmail.com",
  name: "Sivchheng Kheang",
  role: StaffRole.ADMIN,
  isDevBypass: true,
};

export function isDevAuthBypassEnabled(): boolean {
  if (process.env.DEV_AUTH_BYPASS === "true") return true;
  if (process.env.NODE_ENV !== "production" && !isSupabaseServerConfigured()) {
    return true;
  }
  return false;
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
          email: activeStaff.email,
          name: activeStaff.name,
          role: activeStaff.role,
          isDevBypass: true,
        };
      }

      // Fall back to any existing StaffUser record (or seed a default admin) so
      // foreign keys like createdById/performedById never fail with "dev-admin-stub".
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
        email: existingStaff.email,
        name: existingStaff.name,
        role: existingStaff.role,
        isDevBypass: true,
      };
    } catch {
      return DEV_STAFF_FALLBACK;
    }
  }

  if (!isSupabaseServerConfigured()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    return null;
  }

  const staff = await prisma.staffUser.findFirst({
    where: {
      active: true,
      OR: [{ supabaseAuthId: user.id }, { email: user.email }],
    },
  });

  if (!staff) {
    return null;
  }

  return {
    id: staff.id,
    email: staff.email,
    name: staff.name,
    role: staff.role,
  };
}

export async function requireStaffPage(
  allowedRoles?: StaffRole[]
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
  allowedRoles?: StaffRole[]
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
