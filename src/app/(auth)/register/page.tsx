import { redirect } from "next/navigation";
import { getOptionalSession } from "@/lib/session";
import { RegisterForm } from "@/components/auth/register-form";

export default async function RegisterPage() {
  const session = await getOptionalSession();
  if (session?.user) {
    redirect("/");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-6">
      <RegisterForm />
    </main>
  );
}
