import { Suspense } from "react";
import { TrendsView } from "@/components/trends/trends-view";

export const metadata = { title: "Trending now" };

export default function TrendsPage() {
  return (
    <Suspense>
      <TrendsView />
    </Suspense>
  );
}
