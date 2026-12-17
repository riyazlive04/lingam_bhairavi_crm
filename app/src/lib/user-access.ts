/** Saving per-user access ticks (v6, Settings > Users > Access). Maintainer: Sirah Digital. */
import "server-only";
import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { users } from "@/db/schema";
import { audit } from "./audit";
import { ROLES, type Role } from "./constants";
import {
  ACCESS_PRESETS, MODULES, MODULE_LABELS, SELF_LOCKED, areasOf, effectiveAccess, effectiveAreas, normaliseOverrides, parseOverrides, presetTicks,
  type AccessOverrides, type WantTicks,
} from "./rbac";

export class AccessError extends Error {}

type Ticks = WantTicks;

/**
 * Reads r:<module> / w:<module> checkboxes and (v8) a:<module>:<area> boxes from the Access editor. Every module and
 * area is listed, so an unticked box means off.
 */
export function ticksFromForm(form: FormData): Ticks {
  const out: Ticks = {};
  for (const m of MODULES) {
    const defs = areasOf(m);
    out[m] = {
      read: form.get(`r:${m}`) === "on", write: form.get(`w:${m}`) === "on",
      ...(defs.length ? { areas: Object.fromEntries(defs.map((a) => [a.key, form.get(`a:${m}:${a.key}`) === "on"])) } : {}),
    };
  }
  return out;
}

/** Module and area changes between two access states, in plain words for the audit log. */
export function accessChanges(beforeRole: Role, before: AccessOverrides | null, afterRole: Role, after: AccessOverrides | null): Record<string, [unknown, unknown]> {
  const changes: Record<string, [unknown, unknown]> = {};
  const fmt = (x: { read: boolean; write: boolean }) => (x.write ? "write" : x.read ? "read" : "none");
  for (const m of MODULES) {
    const a = effectiveAccess({ role: beforeRole, access: before }, m), b = effectiveAccess({ role: afterRole, access: after }, m);
    if (fmt(a) !== fmt(b)) changes[m] = [fmt(a), fmt(b)];
    const aa = effectiveAreas({ role: beforeRole, access: before }, m), ba = effectiveAreas({ role: afterRole, access: after }, m);
    for (const def of areasOf(m)) {
      if (aa[def.key] !== ba[def.key]) changes[`${m}.${def.key}`] = [aa[def.key] ? "on" : "off", ba[def.key] ? "on" : "off"];
    }
  }
  return changes;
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
      // v8: nor switch off an area of them (for example the Settings company page)
      const areas = ticks[m]?.areas;
      const off = areas ? areasOf(m).filter((a) => areas[a.key] === false) : [];
      if (now.write && off.length) throw new AccessError(`You cannot switch off ${off.map((a) => a.label).join(", ")} in your own ${MODULE_LABELS[m]} access. Ask another admin`);
    }
  }
  const before = parseOverrides(u.access);
  const after = ticks ? normaliseOverrides(role, ticks) : null;
  await db.update(users).set({ role, access: after, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, targetId));
  const changes = accessChanges(u.role as Role, before, role, after);
  if (role !== u.role) changes.role = [u.role, role];
  await audit(db, actorId, "access_change", "user", targetId, { mode: input.mode, ...(input.mode === "preset" ? { preset: input.key } : {}), overrides: after }, changes);
  return { name: u.name, self };
}
