-- Simplify StaffRole to real office roles: ADMIN, MANAGER, TECHNICIAN, USER
-- Converts any existing WAREHOUSE or COORDINATOR accounts to MANAGER.

CREATE TYPE "StaffRole_new" AS ENUM ('ADMIN', 'MANAGER', 'TECHNICIAN', 'USER');

ALTER TABLE "StaffUser" ALTER COLUMN "role" DROP DEFAULT;

ALTER TABLE "StaffUser"
  ALTER COLUMN "role" TYPE "StaffRole_new"
  USING (
    CASE
      WHEN "role"::text IN ('WAREHOUSE', 'COORDINATOR') THEN 'MANAGER'
      ELSE "role"::text
    END
  )::"StaffRole_new";

DROP TYPE "StaffRole";

ALTER TYPE "StaffRole_new" RENAME TO "StaffRole";

ALTER TABLE "StaffUser" ALTER COLUMN "role" SET DEFAULT 'USER';
