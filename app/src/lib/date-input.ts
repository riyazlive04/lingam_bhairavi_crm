/**
 * Date box helpers. Typing a year by hand into <input type="date"> fires a change per digit with values like
 * "0002-12-31", "0020-12-31", "0202-12-31" before "2026-12-31". Maintainer: Sirah Digital.
 */

/** A value still being typed (a year before 1900). An empty value means the box was cleared, which is a real change. */
export const isPartialDate = (v: string) => v !== "" && !(Number(v.slice(0, 4)) >= 1900);
