import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { APP_NAME, FEEDBACK_EMAIL } from "@/lib/client/api";

export const metadata = { title: "Terms of Service", description: `The terms for using ${APP_NAME}.` };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          These terms apply when you use {APP_NAME}. By using the service, as a guest or with an account, you agree to them. If you use {APP_NAME} for a business, you agree on its
          behalf.
        </p>
      }
    >
      <section>
        <h2>A free beta</h2>
        <p>
          {APP_NAME} is in beta and free while we test it. Features, limits and availability may change, things may be slow or occasionally unavailable, and we may add paid plans
          later. We’ll tell you before anything you use becomes paid.
        </p>
      </section>

      <section>
        <h2>Your account</h2>
        <p>Keep your sign-in details secure and tell us if you think someone else has accessed your account. You’re responsible for activity under your account.</p>
      </section>

      <section>
        <h2>Websites and images you provide</h2>
        <ul>
          <li>Only scan websites you own or are authorised to represent, and only upload images you have the right to use.</li>
          <li>
            You keep ownership of your content. You give us permission to process it (fetch, analyse, store and transform it) only to provide {APP_NAME} to you.
          </li>
        </ul>
      </section>

      <section>
        <h2>AI-generated content</h2>
        <ul>
          <li>
            {APP_NAME} uses AI to write copy and create images. Results can be inaccurate or unexpected, so review everything before you publish. You’re responsible for what you
            post.
          </li>
          <li>As between you and us, you own the content you create with {APP_NAME}, to the extent the law allows.</li>
          <li>Stock photos remain subject to their providers’ licences.</li>
        </ul>
      </section>

      <section>
        <h2>Acceptable use</h2>
        <p>Don’t use {APP_NAME} to:</p>
        <ul>
          <li>create unlawful, misleading, hateful, harassing or infringing content, or impersonate others;</li>
          <li>scan or copy websites you aren’t authorised to use;</li>
          <li>get around usage limits, overload the service, scrape it or attempt to break its security.</li>
        </ul>
        <p>We may limit or suspend access that breaks these terms.</p>
      </section>

      <section>
        <h2>No warranty and limited liability</h2>
        <p>
          {APP_NAME} is provided “as is” during the beta, without warranties of any kind. To the extent the law allows, we aren’t liable for indirect or consequential losses, lost
          profits or lost data, and our total liability is limited to the amount you paid us in the previous 12 months (currently nothing, as the service is free).
        </p>
      </section>

      <section>
        <h2>Ending use</h2>
        <p>You can stop using {APP_NAME} at any time and ask us to delete your account. We may end or change the service, and will give reasonable notice where we can.</p>
      </section>

      <section>
        <h2>Changes and contact</h2>
        <p>
          We may update these terms and will revise the date above. Questions? Email <a href={`mailto:${FEEDBACK_EMAIL}`}>{FEEDBACK_EMAIL}</a>. See also our{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
