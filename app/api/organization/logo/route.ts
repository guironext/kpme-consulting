import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { db } from "@/lib/db";

/** Serves the current organization's logo (session-scoped). */
export async function GET() {
  try {
    const session = await requireSession();
    const org = await db.organization.findUnique({
      where: { id: session.organizationId },
      select: { logoBytes: true, logoMimeType: true },
    });
    if (!org?.logoBytes || !org.logoMimeType) {
      return new NextResponse(null, { status: 404 });
    }
    return new NextResponse(Buffer.from(org.logoBytes), {
      headers: {
        "Content-Type": org.logoMimeType,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch {
    return new NextResponse(null, { status: 401 });
  }
}
