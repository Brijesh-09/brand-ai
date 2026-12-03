# Lumora design engine

The design engine turns a brand profile and a topic into finished Instagram content: posts (1080×1350), carousels, stories (1080×1920) and reels (1080×1920 MP4). Its output should look like a professional designer made it for that business. Code lives in `lib/design/`.

```
brand profile + goal + topic + format
        │
        ▼
1. Theme shortlist (deterministic)      lib/design/director.ts  scoreThemes / shortlist
2. Creative director (Gemini → JSON)    lib/design/director.ts  directDesigns  (Zod: lib/design/spec.ts)
3. Proofread + claim check (1 call)     lib/ai/concepts.ts      proofread
4. Visual assets                        lib/design/assets.ts    brand photo → stock → AI image → none
5. Deterministic render                 lib/design/render.ts + compositions.tsx + primitives.tsx
6. QA + targeted fixes                  lib/design/qa.ts + produce.ts
7. Reel motion (scene timeline)         lib/video/motion.ts
```

## Themes (`lib/design/themes.ts`)

A theme is a design system, not a template. Each theme defines:

- **Metadata and personality:** id, name, personality and description.
- **Fit:** the industries, brand traits and goals it suits, and the formats it supports.
- **Compositions per format:** the layouts it may use, in order of preference.
- **Style tokens:** surfaces, alignment, margin, corner radius, headline weight/case/tracking/scale/line height, body scale, kicker style, decoration, image treatment, logo position and footer.
- **Text slots:** kicker, headline, body, bullets and stat, each with a character limit and AI instructions.
- **Image slots:** hero, detail and accent, each with art-direction instructions.
- **Animation:** scene timing, transition, text entrance and image motion presets for reels.
- **Direction:** extra guidance for the creative director.

Brand colors, fonts and logo are always injected at render time.

| Theme | Personality | Typical fit |
|---|---|---|
| Atelier | Quiet luxury, photography-led | Interiors, architecture, hospitality, fashion |
| Gallery | Minimalist, airy | Design, skincare, ceramics, consulting |
| Broadsheet | Editorial, authoritative | Consulting, finance, media, food |
| Megaphone | Bold typography | Fitness, events, streetwear, agencies |
| Showroom | Product showcase | E-commerce, beauty, home goods |
| Interface | Modern SaaS, typographic | Software, AI, fintech, B2B |
| Classroom | Educational, save-worthy | Coaching, health, finance, how-tos |
| Spotlight | Promotional, vibrant | Retail, restaurants, launches |
| Everyday | Lifestyle, human | Cafés, travel, wellness, community |
| Studio | Creative, art-directed | Agencies, design studios, music |

## Compositions (`lib/design/compositions.tsx`)

There are ten layout geometries: fullbleed, split, editorial, poster, card, frame, duo, sidebar, stack and typeonly. Each one:

- computes its geometry once, and uses it both to crop images and to render;
- adapts to 4:5 and 9:16, keeping Instagram's story and reel UI zones clear;
- can render the full design, the background layer only, or the text layer only (reels animate these separately);
- reports element boxes (text, image, logo, footer) for layout QA.

Variety comes from the cross product of themes × compositions × surfaces × brand palettes × fonts, plus the creative director's per-slide image and copy choices. The engine never just recolors one template.

## Theme selection

1. `scoreThemes` ranks themes by industry fit, brand traits, goal and format support, and whether the brand has photos. It applies a penalty for themes used in the brand's recent designs.
2. The top four, kept varied (at least one photo-led and one type-led theme), go to Gemini with their full slot and composition specs.
3. Gemini picks a theme, composition and surface per concept. Normalization makes sure the theme came from the shortlist and the composition is allowed for the format, and that no two concepts (or recent designs) share a theme and composition.

Example shortlists: an interior studio gets Atelier first, a SaaS company Interface, a candle shop Showroom and a gym Megaphone.

## Visual assets (`lib/design/assets.ts`, `lib/design/visuals/`)

For every slide the creative director picks a **visual style** for the concept and an **image directive**. The style is one of: cinematic, minimalist, luxury, editorial, playful, futuristic, lifestyle, abstract or festive. The directive gives a source and, for photos, a full **visual brief**: subject, background, lighting, composition, mood, camera, palette and negative space. Website photos are never the default. At most one concept per set may lean on them, and photos marked as used recently are skipped.

| Source | What | Cost |
|---|---|---|
| `upload` | The user's own images (`/api/uploads`), stored privately and analysed by Gemini (subject, kind, focus point, colours, style notes, suggested role). | free |
| `brand` | Website photos, only after the user turns on "Use photos from my website"; checked for size and sharpness. | free |
| `stock` | Pexels and Pixabay photos (`PEXELS_API_KEY`, `PIXABAY_API_KEY`), ranked by aspect fit; recently used IDs are skipped. | free API |
| `video` | Pexels and Pixabay stock clips for reel scenes. | free API |
| `generate` | Cloudflare Workers AI from the brief, with the visual style, theme art direction, a style reference from uploads, the composition's negative space and the aspect ratio. Identical prompts reuse the stored image; one batched vision check per concept. | Workers AI |
| `abstract` | Procedural backdrops in brand colours: gradient, mesh, texture, shapes, bokeh, lines. | free, local |
| `none` | Typography only. | free |

Fallbacks run in order and never leave a slide empty: the chosen source, then stock, then generated, then abstract.

Every result is stored as an `AssetRef` on `direction.slideAssets` (source, storage path, focus point, fit, preserve). Stock files are copied to storage because their links expire. This allows:

- **Anti-repetition:** recent designs' asset keys are excluded, and sibling concepts in one run share the exclusion set.
- **Background-only edits** (`POST /api/concepts/:id/visual`): the chosen slides get a new visual from any source. Other slides reload their stored assets, the copy, theme and layout stay the same, and the concept is re-rendered and re-checked.

**Rendering:**

- **Uploads and brand photos are preserved:** they are cropped or fitted only, with no theme treatment or grading.
- **Intelligent cropping:**
  - `cover` crops around the analysed focus point, or uses sharp's attention model.
  - `contain` keeps a whole product or person visible on a blurred extension of the photo with a soft shadow. Cutouts sit on a brand-colour backdrop.
- **Other imagery** gets the theme treatment plus the visual-style grade: colour matrix, contrast, vignette and film grain.

**Uploads and roles:** each upload's role is auto, background, subject or style. Every non-style upload appears in every concept, rotated when there are several. Style references are never shown; their analysed style notes steer generated imagery.

## QA and targeted fixes (`lib/design/qa.ts`, `produce.ts`)

| Check | How | Automatic fix |
|---|---|---|
| Text overflow / clipping | Text is measured with the real font files | Gemini rewrites only that field to the slot limit; only that slide is re-rendered |
| Contrast | WCAG ratio per text/background pair; photo scrim is computed from the pixels | Adaptive scrim; otherwise switch to another theme surface |
| Alignment, spacing, overlaps | Element boxes reported by the composition | Re-render that slide with the theme's next composition |
| Logo placement | Logo box inside the canvas and safe zones, clear of text | Same as above |
| Instagram safe zones | Text and logo outside the top/bottom UI on stories and reels | Same as above |
| Image cropping and quality | Attention crop; upscale factor; sharpness and size checks on real photos | Fall back to another source |
| AI image artifacts | Batched vision check | Regenerate only that image |
| Brand consistency | Palette and logo checks; font fallback warnings | n/a |
| Dimensions | PNG metadata check | n/a |
| Repetition | Theme and composition compared with the last 3 designs | Penalized at selection time |
| Business claims | Proofread call checks the copy against brand facts | Unsupported claims are softened and listed |

Results are stored in `concepts.validation` and shown as badges on the results page.

## Reels

The creative director returns a scene timeline: `{ durationSec, imageMotion, textIn, transition }` per scene, with defaults from the theme's animation config. `lib/video/motion.ts` turns each scene's background and text layers into a clip using reusable presets:

- **Image motion:** push-in, pull-out, pan-left, pan-right, pan-up, still.
- **Text entrance:** rise, fade, slide-left, drop.
- **Transitions between scenes:** fade, dissolve, slideleft, slideup, wipeleft, smoothleft, circleopen.

- **Scenes use different visuals** (the same photo is never repeated). They mix stock clips, stills and animated abstract backdrops.
- **Video scenes:** the clip fills the composition's image box. The rest of the background layer (scrim, panels, decoration) is matted out by rendering it once over black and once over white and taking the difference. It then sits on top of the moving clip with the text layer, so any composition works with video.
- **Motions:** `cinematic` is an eased push-in with drift. `parallax` pans the background one way while the text layer drifts the other; abstract scenes default to it.

The output is an H.264 MP4 at 30 fps with a silent AAC track.

## Rendering: HTML/CSS evaluation

The static renderer is Satori: JSX with an HTML/CSS (flexbox) subset, rendered to SVG and then to PNG via Sharp. I compared it with headless Chromium (Playwright/Puppeteer):

- **Determinism and speed:** Satori renders one 1080×1350 slide in about 0.1–0.4 s with no browser process. Chromium needs a 100+ MB binary and cold starts of several seconds, which is a poor fit for serverless functions.
- **CSS coverage:** Satori lacks grid, filters and some advanced CSS. Every composition here is built from absolute positioning and flexbox, which Satori supports fully, so nothing is lost.
- **Reel compatibility:** reels need each scene as separate background and text layers. Satori renders both layers from the same component by toggling a `layer` prop, and ffmpeg animates them. With Chromium this would need two page renders per scene and transparent screenshots.
- **Exact text:** text is measured with the same font files (opentype.js) that Satori embeds, so the QA overflow check matches the final pixels exactly.

Decision: keep Satori (HTML/CSS subset) for static designs and reel layers. If a future theme needs CSS that Satori can't do, a Chromium renderer could be added behind the same `renderDesign` interface.
