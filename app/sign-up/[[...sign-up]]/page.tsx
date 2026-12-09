import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";
import { AuthShell } from "@/components/layout/auth-shell";

export const metadata = { title: "Créer un compte" };

export default function SignUpPage() {
  return (
    <AuthShell>
      <Suspense>
        <SignUp />
      </Suspense>
    </AuthShell>
  );
}
