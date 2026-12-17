/** Saving per-user access ticks (v6, Settings > Users > Access). Maintainer: Sirah Digital. */
import "server-only";
import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { users } from "@/db/schema";
import { audit } from "./audit";
import { ROLES, type Role } from "./constants";
import {
  ACCESS_PRESETS, MODULES, SELF_LOCKED, effectiveAccess, normaliseOverrides, parseOverrides, presetTicks, type Module,
} from "./rbac";

export class AccessError extends Error {}

type Ticks = Partial<Record<Module, { read: boolean; write: boolean }>>;

/** Reads r:<module> / w:<module> checkboxes from the Access form. Every module is listed, so an unticked box means off. */
export function ticksFromForm(form: FormData): Ticks {
  const out: Ticks = {};
  for (const m of MODULES) out[m] = { read: form.get(`r:${m}`) === "on", write: form.get(`w:${m}`) === "on" };
  return out;
}

/**
 * Saves a user's access. mode "ticks" stores the given ticks, "preset" applies a named preset (and its role),
 * "reset" goes back to the role defaults. The admin can never take settings or users away from themselves.
 * Bumps the user's session version so the new access applies from their next sign in on every device.
 * Returns the user's name for the message.
 */
export async function saveUserAccess(db: DB, actorId: number, targetId: number, input: { mode: "ticks"; ticks: Ticks } | { mode: "preset"; key: string } | { mode: "reset" }): Promise<{ name: string; self: boolean }> {
  const [u] = await db.select({ id: users.id, name: users.name, role: users.role, access: users.access }).from(users).where(eq(users.id, targetId)).limit(1);
  if (!u || !(u.role in ROLES)) throw new AccessError("User not found");
  const self = actorId === targetId;
  let role = u.role as Role;
  let ticks: Ticks | null = null;
  if (input.mode === "ticks") ticks = input.ticks;
  if (input.mode === "preset") {
    const p = ACCESS_PRESETS.find((x) => x.key === input.key);
    if (!p) throw new AccessError("Unknown preset");
    if (self && p.role !== role) throw new AccessError("You cannot apply a preset to your own account");
    role = p.role;
    ticks = presetTicks(p.key);
  }
  if (self && ticks) {
    for (const m of SELF_LOCKED) {
      const now = effectiveAccess({ role, access: parseOverrides(u.access) }, m);
      if (now.write && !(ticks[m]?.write)) throw new AccessError("You cannot remove your own Settings or Users access. Ask another admin");
    }
  }
  const before = parseOverrides(u.access);
  const after = ticks ? normaliseOverrides(role, ticks) : null;
  await db.update(users).set({ role, access: after, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, targetId));
  const changes: Record<string, [unknown, unknown]> = {};
  for (const m of MODULES) {
    const a = effectiveAccess({ role: u.role as Role, access: before }, m), b = effectiveAccess({ role, access: after }, m);
    const fmt = (x: { read: boolean; write: boolean }) => (x.write ? "write" : x.read ? "read" : "none");
    if (fmt(a) !== fmt(b)) changes[m] = [fmt(a), fmt(b)];
  }
  if (role !== u.role) changes.role = [u.role, role];
  await audit(db, actorId, "access_change", "user", targetId, { mode: input.mode, ...(input.mode === "preset" ? { preset: input.key } : {}), overrides: after }, changes);
  return { name: u.name, self };
}
