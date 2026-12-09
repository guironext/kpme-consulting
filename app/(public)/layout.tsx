import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

/** Shared chrome of every public (marketing) page. */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-light flex min-h-screen flex-col bg-white">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
