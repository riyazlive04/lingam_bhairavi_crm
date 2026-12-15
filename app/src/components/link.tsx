/**
 * The app's Link: next/link that loads the whole page as soon as the pointer rests on it (or a finger
 * touches it), so the click opens instantly. The loaded page is kept for `staleTimes` in next.config.ts.
 * Use this instead of "next/link" everywhere. Pass unstable_dynamicOnHover={false} to opt out.
 * Safe because no page writes data or starts a download when it renders (downloads use plain <a>).
 */
import NextLink from "next/link";
import type { ComponentProps, ComponentType } from "react";

type Props = ComponentProps<typeof NextLink> & { unstable_dynamicOnHover?: boolean };
// In the App Router, "next/link" resolves to next/dist/client/app-dir/link, which supports
// unstable_dynamicOnHover (Next 15.5); the public type of "next/link" does not list it yet.
const AppLink = NextLink as unknown as ComponentType<Props>;

export default function Link(props: Props) {
  return <AppLink unstable_dynamicOnHover {...props} />;
}
