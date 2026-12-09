import { Suspense } from "react";
import {
  AppMobileChrome,
  AppSidebar,
  MobileChromeSkeleton,
  SidebarSkeleton,
} from "@/components/layout/app-shell";
import AppLoading from "./loading";

/**
 * Authenticated chrome. The session-bound sidebar streams in its own Suspense
 * boundary; `{children}` is a sibling so page navigations are not held behind
 * the shell's session read (Cache Components / Instant Navigations).
 * See https://nextjs.org/docs/app/guides/authentication-with-cache-components
 *
 * Navigations into this layout from outside are allowed to block on the session.
 * Child pages also set `instant = false` for sibling hops (layout opt-out does not cover them).
 */
export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <Suspense fallback={<SidebarSkeleton />}>
        <AppSidebar />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Suspense fallback={<MobileChromeSkeleton />}>
          <AppMobileChrome />
        </Suspense>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
          <Suspense fallback={<AppLoading />}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
}
