"use client";
/** Last-resort error screen when the root layout itself fails (replaces Next.js's bare "Application error" page). */
import "./globals.css";
import { ErrorScreen } from "@/components/error-screen";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en-IN">
      <body className="antialiased">
        <ErrorScreen error={error} reset={reset} />
      </body>
    </html>
  );
}
