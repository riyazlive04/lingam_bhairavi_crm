import { NextResponse } from "next/server";

/**
 * 303 redirect to a path on this site, sent as a relative Location.
 * Behind nginx or Caddy the request URL holds the container's own address (0.0.0.0:3000),
 * so building an absolute URL from req.url would send the browser there.
 */
export function seeOther(path: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}
