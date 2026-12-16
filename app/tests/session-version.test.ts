/** v6: the session token carries the user's session version, so signing out ends old tokens on the server. */
import { describe, expect, it } from "vitest";
import { signSession, verifySession } from "@/lib/session";

describe("session version", () => {
  it("round-trips the version and treats old tokens without one as version 0", async () => {
    const u = { id: 7, name: "Test", email: "t@lbe.demo", role: "sales" as const };
    expect((await verifySession(await signSession(u, 3)))?.sv).toBe(3);
    expect((await verifySession(await signSession(u)))?.sv).toBe(0);
    expect(await verifySession("not-a-token")).toBeNull();
  });
});
