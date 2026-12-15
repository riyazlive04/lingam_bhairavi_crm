"use client";
/** Error screen for every signed-in page: keeps the menu, reloads by itself after a deploy (see ErrorScreen). */
import { ErrorScreen } from "@/components/error-screen";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen error={error} reset={reset} />;
}
