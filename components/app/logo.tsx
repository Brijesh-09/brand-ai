import Link from "next/link";
import { APP_NAME } from "@/lib/client/api";

export function AppLogo() {
  return (
    <Link href="/" className="group flex items-center gap-2.5" aria-label={`${APP_NAME} home`}>
      <span className="relative grid size-8 place-items-center overflow-hidden rounded-[10px] bg-gradient-brand shadow-[0_6px_20px_-6px] shadow-brand/60 transition-transform duration-300 group-hover:rotate-[-6deg] group-hover:scale-105">
        <span className="absolute inset-[3px] rounded-[7px] border border-white/40" />
        <span className="size-2.5 rounded-full bg-white" />
      </span>
      <span className="text-[17px] font-semibold tracking-tight">{APP_NAME}</span>
    </Link>
  );
}
