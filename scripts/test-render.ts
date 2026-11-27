import fs from "node:fs";
import sharp from "sharp";
import { renderConcept } from "@/lib/render/render";
import { LAYOUTS, type BrandProfile, type ConceptDirection } from "@/lib/schemas";

const out = process.argv[2];
const profile: BrandProfile = {
  businessName: "Fern & Ember", tagline: "Small-batch candles", description: "", industry: "Home fragrance",
  products: [], targetAudience: "", positioning: "", customerProblems: [], personality: [], voice: "", visualStyle: "", imageryStyle: "",
  colors: { primary: "#2F5D50", secondary: "#C9A27E", accent: "#E8B04B", background: "#F7F3EE", text: "#1E2421" },
  fonts: { heading: "Fraunces", body: "DM Sans", detected: [] }, logoUrl: null, website: "https://fernandember.com",
};
(async () => {
  // synthetic "photo": soft gradient with noise blobs
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><defs><radialGradient id="g" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#f3d9b1"/><stop offset=".5" stop-color="#a9744f"/><stop offset="1" stop-color="#3b2a20"/></radialGradient></defs><rect width="1024" height="1536" fill="url(#g)"/><circle cx="520" cy="700" r="180" fill="#fff6e0" opacity=".8"/><rect x="430" y="820" width="180" height="300" rx="20" fill="#e9e2d6"/></svg>`;
  const img = await sharp(Buffer.from(svg)).png().toBuffer();
  const logo = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100"><text x="0" y="70" font-size="64" font-family="Georgia" fill="#2F5D50">Fern &amp; Ember</text></svg>`)).png().toBuffer();
  const tones = ["brand", "light", "dark"] as const;
  let n = 0;
  for (const layout of LAYOUTS) {
    const d: ConceptDirection = {
      name: layout, direction: "", storytelling: "", layout, tone: tones[n % 3], imagePrompts: ["x"], cta: "Shop the collection",
      caption: "", hashtags: [],
      slides: [{ role: "cover", kicker: "New season", headline: "Slow evenings deserve a scent this good", body: "Hand-poured soy candles with notes of cedar, amber and smoked vanilla.", bullets: null, stat: null, useImage: true }],
    };
    const r = await renderConcept({ profile, direction: d, images: [img], logoPng: n % 2 ? logo : null });
    fs.writeFileSync(`${out}/single-${layout}.png`, r.slides[0]);
    console.log(layout, d.tone, JSON.stringify(r.validation));
    n++;
  }
  const car: ConceptDirection = {
    name: "car", direction: "", storytelling: "", layout: "editorial", tone: "light", imagePrompts: ["a", "b"], cta: "Find your scent",
    caption: "", hashtags: [],
    slides: [
      { role: "cover", kicker: "Guide", headline: "How to make a candle burn evenly every time", body: null, bullets: null, stat: null, useImage: true },
      { role: "point", kicker: "Step one", headline: "Let the first burn reach the edges", body: "Two to three hours sets the memory for every burn after it.", bullets: null, stat: null, useImage: false },
      { role: "list", kicker: null, headline: "Keep the flame happy", body: null, bullets: ["Trim wicks to 5mm", "Avoid drafty windows", "Burn under four hours"], stat: null, useImage: true },
      { role: "stat", kicker: "Rule of thumb", headline: "hours maximum per burn", body: null, bullets: null, stat: "4", useImage: false },
      { role: "cta", kicker: null, headline: "Ready for a cleaner burn?", body: "Explore our cedar and amber collection.", bullets: null, stat: null, useImage: false },
    ],
  };
  for (const layout of ["editorial", "immersive", "card"] as const) {
    const r = await renderConcept({ profile, direction: { ...car, layout, tone: layout === "card" ? "brand" : car.tone }, images: [img, img], logoPng: logo });
    r.slides.forEach((s, i) => fs.writeFileSync(`${out}/car-${layout}-${i + 1}.png`, s));
    console.log("carousel", layout, JSON.stringify(r.validation));
  }
})().catch((e) => { console.error(e); process.exit(1); });
