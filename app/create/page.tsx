import { Suspense } from "react";
import { CreateStudio } from "@/components/create/create-studio";

export const metadata = { title: "Create content" };

export default function CreatePage() {
  return (
    <Suspense>
      <CreateStudio />
    </Suspense>
  );
}
