import { clerkMiddleware } from "@clerk/nextjs/server";

// Kept bare on purpose: access control is enforced server-side in each page,
// Server Action and Route Handler (see lib/auth/session.ts), never only here.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
