"use client";

import { useEffect, useState } from "react";
import { UserButton } from "@clerk/nextjs";

/**
 * Defers Clerk's UserButton until the client has mounted.
 * Rendering it inside streamed Suspense chrome can abort the server boundary
 * (React #419) when Clerk's client widgets aren't ready during SSR.
 */
export function UserMenu() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <span className="inline-block size-8 shrink-0 rounded-full bg-muted" aria-hidden />;
  }

  return <UserButton />;
}
