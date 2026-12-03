import Link from "next/link";
import { APP_NAME } from "@/lib/client/api";
import { cn } from "@/lib/utils";

/** Lumora mark: an ink tile with a rising coral sun. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-foreground", className)} aria-hidden>
      <span className="absolute -bottom-[45%] left-1/2 size-[78%] -translate-x-1/2 rounded-full bg-brand" />
      <span className="absolute bottom-[22%] left-1/2 h-[2px] w-[62%] -translate-x-1/2 rounded-full bg-background/90" />
    </span>
  );
}

export function AppLogo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("group flex items-center gap-2.5", className)} aria-label={`${APP_NAME} home`}>
      <LogoMark className="transition-transform duration-300 group-hover:-rotate-6" />
      <span className="text-[17px] font-semibold tracking-[-0.02em]">{APP_NAME}</span>
    </Link>
  );
}
