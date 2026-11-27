import { Suspense } from "react";
import { ScanFlow } from "@/components/scan/scan-flow";

export const metadata = { title: "Scanning your website" };

export default function ScanPage() {
  return (
    <Suspense>
      <ScanFlow />
    </Suspense>
  );
}
