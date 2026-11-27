# Onbrand: brand-aware Instagram content creator

Enter a website, and Onbrand learns the business and its brand (products, audience, positioning, logo, colors, fonts, voice). It then designs Instagram posts and five-slide carousels that look like the brand made them.

## Quick start

```bash
npm install
cp .env.example .env.local   # then fill in the values below
npm run dev
```

### 1. Supabase

1. Run `supabase/migrations/20261125000000_init.sql` in the Supabase SQL editor, or use `supabase db push`. It creates the tables, RLS policies, the `reserve_usage` function and the private `creatives` storage bucket.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and **`SUPABASE_SECRET_KEY`** (server only).
3. Under Auth → URL Configuration, add `http://localhost:3000/auth/callback` (and your production URL) to the redirect allow-list. Email + password and magic links both work out of the box.

### 2. Text generation (Gemini by default)

Set `GEMINI_API_KEY`; a free key from Google AI Studio works. The default model is `gemini-3.8-flash`, changeable with `GEMINI_TEXT_MODEL` and `GEMINI_FAST_MODEL`.

The text layer lives in `lib/ai/llm.ts`. It sends each request with a JSON schema, parses the reply and validates it with Zod. When validation fails, it retries once and feeds the errors back to the model. It backs off on rate limits, following Gemini's suggested retry delay, and limits how many calls run at once (`TEXT_CONCURRENCY`). To switch back to OpenAI, set `TEXT_GENERATION_PROVIDER=openai` and `OPENAI_API_KEY`. To add another provider, implement `TextProvider` (`lib/ai/text/`) and register it.

On the free tier, Google may use your prompts to improve its products, and per-minute and per-day request limits apply.

### 3. Security

Set `GUEST_TOKEN_SECRET` to a random string of 32 characters or more. It signs guest ids and hashes IP addresses.

### 4. Image generation (Cloudflare Workers AI by default)

1. Run `supabase/migrations/20261127000000_image_generation.sql`. It adds image usage tracking, the `generated_images` log and the `reserve_image_quota` rate-limit function.
2. Set `IMAGE_GENERATION_PROVIDER=cloudflare`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (with Workers AI permission) and `CLOUDFLARE_IMAGE_MODEL` (default `@cf/black-forest-labs/flux-2-klein-4b`).
3. Run `npm run test:image -- /tmp` to make one live call and save the result.

The image code lives in `lib/images/`. `service.ts` handles rate limits, usage records, concurrency, retries, base64 decoding/validation and Storage uploads. `registry.ts` picks the provider. To add Gemini, fal.ai or another FLUX host, implement `ImageProvider` and register it. Set `IMAGE_GENERATION_PROVIDER=openai` to use OpenAI images instead.

### 5. Optional: Firecrawl

With `FIRECRAWL_API_KEY` set, pages are fetched through Firecrawl, which handles JavaScript-heavy and bot-protected sites. Without it, a built-in crawler with SSRF protection is used.

## How it works

```
URL → crawl (SSRF-safe) → brand analysis (Gemini, vision) → brand profile (editable) → 5 ideas
    → creative directions ×3 (distinct layouts) → proofread → image generation (no text)
    → render text/logo/colors with Satori at 1080×1350 → validate → Supabase Storage
```

- **Hybrid rendering.** Image models only produce text-free imagery. All typography is typeset by `lib/render`, which uses Satori, Sharp and the brand's Google Fonts. Line breaks are measured with the actual font file, so text can never clip.
- **Validation.** Every design is checked for exact dimensions, WCAG contrast (scrim strength over photos is computed from the image pixels), text fit and palette use. An AI proofreading pass also runs on all copy. The results appear as badges in the UI.
- **Five layout families:** immersive, split, editorial, bold and card. The three concepts in a request always use different families, tones and storytelling.
- **Background jobs.** Scans and generations run in `after()` and track honest, step-by-step progress in the `jobs` table. The UI polls that table. Stuck jobs are failed automatically, and failed generations refund their usage.

## Usage limits

| | Guest (no account) | Signed-in |
|---|---|---|
| Website scan | ✓ (IP-limited) | ✓ |
| Content ideas | ✓ | ✓ |
| Single posts | 2 total | ✓ |
| Concepts per request | `GUEST_CONCEPTS_PER_REQUEST` (1) | 3 |
| Carousels, regenerate, library | n/a | ✓ |

Limits are enforced server-side by the atomic `reserve_usage` Postgres function. Guests are limited per signed guest cookie **and** per hashed IP per day, so clearing cookies does not reset the limit. When a guest signs up, their brand and posts move to the new account. Every limit can be changed with an environment variable (see `.env.example`).

## Scripts

```bash
npm run typecheck
npm run lint
npm run test:crawl -- example.com             # crawl + SSRF checks against a live site
npm run test:render -- /tmp/out                 # render all layout families to PNGs (no API keys needed)
```

## Project map

- `app/`: pages (landing, `/scan/[jobId]`, `/brand`, `/create`, `/create/[id]`, `/dashboard`, `/library`, `/login`) and API routes (`app/api/*`)
- `lib/crawl`: crawler, HTML/CSS brand-asset extraction
- `lib/ai`: brand analysis, ideas, creative direction + proofreading, image generation
- `lib/render`: fonts, color/contrast, text fitting, layout templates, renderer
- `lib/pipeline`: background scan and generation jobs
- `lib/security`: URL validation, SSRF-safe fetch, guest identity
- `supabase/migrations`: schema, RLS and storage
