import { describe, expect, it } from "vitest";
import { errorCode } from "../errorCode";

describe("errorCode", () => {
  it("returns Prisma codes and error names, never messages", () => {
    expect(errorCode(Object.assign(new Error("Transaction already closed: secret details"), { code: "P2028" }))).toBe("P2028");
    expect(errorCode(new TypeError("x is undefined"))).toBe("TypeError");
    expect(errorCode({ code: "not a code; DROP TABLE" })).toBe("UNKNOWN");
    expect(errorCode("boom")).toBe("UNKNOWN");
  });
});
