import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="relative flex flex-1 items-center justify-center px-4 py-16">
      <div className="bg-dots pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="relative w-full max-w-[400px] rounded-3xl border border-border/70 bg-background p-7 shadow-[0_30px_80px_-30px_rgba(30,20,70,0.3)] sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Save your brand, create carousels and keep every design in your library.</p>
        <div className="mt-6">
          <Suspense>
            <AuthForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
