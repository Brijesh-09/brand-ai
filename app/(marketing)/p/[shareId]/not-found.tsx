import { UrlForm } from "@/components/landing/url-form";

export default function ShareNotFound() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">This link isn&rsquo;t available</h1>
      <p className="mb-8 mt-2 text-muted-foreground">Its owner may have turned it off. You can still make a post for your own brand.</p>
      <UrlForm size="md" />
    </div>
  );
}
