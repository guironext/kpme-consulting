"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Re-renders the onboarding page regularly: as soon as an administrator validates
 * the request, the server component redirects to the role home.
 */
export function PendingWatcher({ intervalMs = 8000 }: { intervalMs?: number }) {
  const router = useRouter();
  const [checking, startTransition] = useTransition();

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);

  return (
    <Button type="button" variant="outline" disabled={checking} onClick={() => startTransition(() => router.refresh())}>
      <RefreshCw className={checking ? "size-4 animate-spin" : "size-4"} aria-hidden />
      {checking ? "Vérification…" : "Vérifier maintenant"}
    </Button>
  );
}
