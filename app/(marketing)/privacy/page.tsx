import Link from "next/link";
import { LegalPage } from "@/components/legal/legal-page";
import { APP_NAME, FEEDBACK_EMAIL } from "@/lib/client/api";

export const metadata = { title: "Privacy Policy", description: `How ${APP_NAME} collects, uses and protects your information.` };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          {APP_NAME} (“we”, “us”) turns a business website into on-brand Instagram content. This policy explains what we collect, why, who helps us run the service and the choices you
          have. {APP_NAME} is a free beta, and we collect only what we need to make it work.
        </p>
      }
    >
      <section>
        <h2>What we collect</h2>
        <ul>
          <li>
            <b>Account details:</b> your email address and a securely hashed password, or the sign-in links we email you. Passwords are handled by our authentication provider; we
            never see them.
          </li>
          <li>
            <b>Websites you scan:</b> when you enter a website, we fetch its public pages and extract text, colors, fonts, the logo and photos to build a brand profile. Website photos are
            only used in your designs after you turn on “Use photos from my website”.
          </li>
          <li>
            <b>What you create:</b> your brand profile, goal, ideas, topics, generated images and captions, and any images you upload. Uploaded images are stored privately, and
            location and camera metadata are removed when they are processed.
          </li>
          <li>
            <b>Usage and security data:</b> counts of scans, posts and other actions to apply free limits, plus a hashed (not raw) IP address and a signed visitor ID cookie so people
            can try {APP_NAME} without an account and the free limits can’t be abused.
          </li>
          <li>
            <b>Product statistics:</b> which steps people reach (for example visited, scanned, downloaded), the site or link they came from, and an anonymous visitor code. The code is
            made from the date, IP address and browser type, changes every day and can’t be turned back into them. If you have scanned a website or have an account, steps are also
            linked to your visitor ID or account. These stay in our own database and are only used to improve {APP_NAME}.
          </li>
          <li>
            <b>Feedback:</b> if you email us, we receive your message and email address.
          </li>
        </ul>
      </section>

      <section>
        <h2>How we use it</h2>
        <ul>
          <li>To build your brand profile and create, store and show your content.</li>
          <li>To keep your work in your account, including content you made before signing up.</li>
          <li>To apply usage limits, prevent abuse and keep the service secure.</li>
          <li>To answer your messages and improve {APP_NAME}.</li>
        </ul>
        <p>
          Your designs are private unless you choose “Share link”. Anyone with that link can then see the design, its caption and the business name and website it was made from, until you
          turn the link off.
        </p>
        <p>We do not sell your information, show ads or use advertising trackers.</p>
      </section>

      <section>
        <h2>Services that process data for us</h2>
        <p>To create your content we send the minimum needed to these providers:</p>
        <ul>
          <li>
            <b>Supabase</b>: database, sign-in and file storage.
          </li>
          <li>
            <b>Google Gemini API</b>: analyses website text and images and writes ideas and copy. While {APP_NAME} is in beta we use Gemini’s free tier, under which Google may use
            submitted content to improve its products, so please don’t enter confidential information.
          </li>
          <li>
            <b>Cloudflare Workers AI</b>: generates images from text descriptions.
          </li>
          <li>
            <b>Google Trends and Google News</b>: we look up public trends and headlines using your region and industry keywords only.
          </li>
          <li>
            <b>Stock photo providers (Pexels, Pixabay)</b>: when enabled, we send short search phrases to find photos.
          </li>
          <li>
            <b>Our hosting provider</b>: runs the website and processes requests.
          </li>
        </ul>
        <p>Our homepage also shows a badge loaded from IndieShip, which receives standard request data such as your IP address when it loads.</p>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>
          We use only essential cookies: one to keep you signed in and one signed visitor ID for guests. There are no analytics or advertising cookies.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          We keep your account, brand profiles and content while your account is active. Guest content is kept so you can claim it after signing up. Ask us and we’ll delete your
          account and content.
        </p>
      </section>

      <section>
        <h2>Your choices and rights</h2>
        <p>
          You can view and download your content in the app at any time. To access, correct or delete your data, or to ask a question about privacy, email{" "}
          <a href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(`${APP_NAME} privacy request`)}`}>{FEEDBACK_EMAIL}</a>. Depending on where you live you may have
          additional rights, and we’ll honour them.
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>{APP_NAME} is for businesses and isn’t directed at children under 16.</p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          We’ll update this page if our practices change and revise the date above. See also our <Link href="/terms">Terms of Service</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
