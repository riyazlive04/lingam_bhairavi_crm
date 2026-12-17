import { canRead, canSeeSellingValues, canWrite, roleOf, type Who } from "@/lib/rbac";

/**
 * AMC and service call permissions (module "amc"):
 * - field work (record visits, reschedule, update and resolve calls): anyone with write on "amc" (admin, sales, engineer)
 * - contract management (create, renew, cancel, assign engineers, dispatch calls): admin and sales
 * - contract value and billing figures: roles that see commercial figures (engineers do not, same as projects)
 */
export function amcAccess(who: Who) {
  const role = roleOf(who);
  const write = canWrite(who, "amc");
  const manage = write && (role === "admin" || role === "sales");
  return {
    write,
    manage,
    money: canSeeSellingValues(role),
    billing: canRead(who, "billing"),
  };
}
