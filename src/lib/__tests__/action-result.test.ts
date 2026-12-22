import { describe, expect, it, vi } from "vitest";
import { actionErr, toFriendlyErrorMessage } from "../action-result";

describe("toFriendlyErrorMessage & actionErr", () => {
  it("hides Prisma invocation / missing column errors from the frontend", () => {
    const rawPrismaErr = new Error(
      "Invalid `prisma.purchaseOrder.findUnique()` invocation:\n\nThe column `ItemCatalog.sku` does not exist in the current database."
    );
    rawPrismaErr.name = "PrismaClientKnownRequestError";

    const msg = toFriendlyErrorMessage(rawPrismaErr);
    expect(msg).not.toMatch(/prisma/i);
    expect(msg).not.toContain("ItemCatalog.sku");
    expect(msg).not.toContain("findUnique");
    expect(msg.toLowerCase()).toContain("refresh");
  });

  it("maps Prisma constraint and connection error codes to friendly text", () => {
    const uniqueErr = Object.assign(
      new Error("Unique constraint failed on the fields: (`serialNumber`)"),
      {
        name: "PrismaClientKnownRequestError",
        code: "P2002",
        meta: { target: ["serialNumber"] },
      }
    );
    expect(toFriendlyErrorMessage(uniqueErr)).toBe(
      "This serial number already exists."
    );

    const fkErr = Object.assign(new Error("Foreign key constraint failed"), {
      name: "PrismaClientKnownRequestError",
      code: "P2003",
    });
    expect(toFriendlyErrorMessage(fkErr)).toBe(
      "This record is linked to other items and cannot be modified right now."
    );

    const connErr = Object.assign(new Error("Can't reach database server"), {
      name: "PrismaClientInitializationError",
      code: "P1001",
    });
    expect(toFriendlyErrorMessage(connErr)).toContain(
      "Cannot reach the database"
    );
  });

  it("hides runtime crashes, stack traces, and network codes", () => {
    expect(
      toFriendlyErrorMessage(
        new TypeError("Cannot read properties of undefined (reading 'id')")
      )
    ).toBe("Something went wrong while saving your changes. Please try again.");

    expect(
      toFriendlyErrorMessage(new Error("connect ECONNREFUSED 127.0.0.1:5432"))
    ).toBe("Unable to connect right now. Please check your connection and try again.");

    expect(
      toFriendlyErrorMessage(new Error("Line 1\nLine 2 internal trace"))
    ).toBe("Something went wrong while saving your changes. Please try again.");
  });

  it("preserves concise user-facing validation and domain messages", () => {
    expect(toFriendlyErrorMessage(new Error("Purchase order not found"))).toBe(
      "Purchase order not found"
    );
    expect(
      toFriendlyErrorMessage(new Error("Serial already exists: KMPMINI26000190"))
    ).toBe("Serial already exists: KMPMINI26000190");
    expect(toFriendlyErrorMessage("Unauthorized: Please sign in.")).toBe(
      "Unauthorized: Please sign in."
    );
  });

  it("logs sanitized server errors inside actionErr without exposing them", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = actionErr(new Error("Invalid `prisma.user.create()` invocation"));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe(
        "Something went wrong while saving your changes. Please try again."
      );
    }
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
