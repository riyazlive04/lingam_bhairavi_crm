import { canRead, canSeeSellingValues, canWrite, roleOf, type Who } from "@/lib/rbac";

/**
 * AMC and service call permissions (module "amc"):
 * - field work (record visits, reschedule, update and resolve calls): anyone with write on "amc" (admin, sales, engineer)
 * - contract management (create, renew, cancel, assign engineers, dispatch calls): admin and sales
 * - contract value and billing figures: roles that see commercial figures (engineers do not, same as projects)
 * - edit a saved contract (site, scope, systems, dates, value, visits, engineer): admin, sales and the coordinator
 * - extinguisher register (import the customer's list, add and edit units): admin, sales and the coordinator
 * - extinguisher monthly checks on a visit: same as field work (anyone with write on "amc")
 */
export function amcAccess(who: Who) {
  const role = roleOf(who);
  const write = canWrite(who, "amc");
  const manage = write && (role === "admin" || role === "sales");
  // the coordinator reads AMC by default and keeps the register without other AMC write rights
  const register = manage || (role === "coordinator" && canRead(who, "amc"));
  return {
    write,
    manage,
    register,
    edit: register,
    money: canSeeSellingValues(role),
    billing: canRead(who, "billing"),
  };
}
