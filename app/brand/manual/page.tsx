import { Suspense } from "react";
import { ManualBrandForm } from "@/components/brand/manual-form";

export const metadata = { title: "Tell us about your brand" };

export default function ManualBrandPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-sm font-medium text-brand">Manual setup</p>
      <h1 className="mt-1.5 text-3xl font-semibold tracking-tight">Tell us about your business</h1>
      <p className="mt-2 text-muted-foreground">A few details are enough. We'll fill in the rest and you can refine it next.</p>
      <div className="mt-8">
        <Suspense>
          <ManualBrandForm />
        </Suspense>
      </div>
    </div>
  );
}
