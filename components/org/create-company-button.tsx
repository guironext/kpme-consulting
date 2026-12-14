import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CREATE_HREF = "/gestionnaire/societe/nouvelle";

/** Link to the dedicated create-company page. */
export function CreateCompanyButton({
  label = "Nouvelle société",
  variant = "outline",
  size = "sm",
  className,
}: {
  label?: string;
  variant?: "default" | "secondary" | "outline" | "ghost";
  size?: "default" | "sm" | "lg";
  className?: string;
}) {
  return (
    <Link href={CREATE_HREF} className={buttonVariants({ variant, size, className })}>
      <Plus className="size-4" aria-hidden />
      {label}
    </Link>
  );
}

/** Dark-hero variant used on the gestionnaire home. */
export function CreateCompanyHeroButton({ className }: { className?: string }) {
  return (
    <CreateCompanyButton
      size="lg"
      variant="outline"
      className={cn(
        "h-12 w-full justify-center border-white/35 bg-transparent text-white shadow-none",
        "hover:bg-white/10 hover:text-white",
        className,
      )}
    />
  );
}
