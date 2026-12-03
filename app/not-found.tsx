import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <p className="text-7xl font-semibold tracking-[-0.05em] text-muted-foreground/30">404</p>
      <h1 className="mt-2 text-2xl font-semibold">This page wandered off-brand</h1>
      <p className="mt-2 text-muted-foreground">The page you're looking for doesn't exist.</p>
      <Link href="/" className={cn(buttonVariants(), "mt-6 h-11 rounded-full px-6")}>
        Back home
      </Link>
    </div>
  );
}
