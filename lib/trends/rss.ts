/** Minimal, dependency-free RSS 2.0 item parser for trusted-format public feeds. */
export type RssItem = { title: string; link: string | null; pubDate: string | null; source: string | null; sourceUrl: string | null; fields: Record<string, string[]> };

const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .trim();

export function parseRss(xml: string, limit = 50): RssItem[] {
  const items: RssItem[] = [];
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    if (items.length >= limit) break;
    const body = m[1];
    const fields: Record<string, string[]> = {};
    for (const f of body.matchAll(/<([a-zA-Z_][\w:.-]*)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
      (fields[f[1]] ??= []).push(decode(f[3]));
    }
    const sourceTag = body.match(/<source\b[^>]*url="([^"]*)"[^>]*>([\s\S]*?)<\/source>/);
    const title = fields.title?.[0];
    if (!title) continue;
    items.push({
      title: decode(title),
      link: fields.link?.[0] ?? null,
      pubDate: fields.pubDate?.[0] ?? null,
      source: sourceTag ? decode(sourceTag[2]) : null,
      sourceUrl: sourceTag ? decode(sourceTag[1]) : null,
      fields,
    });
  }
  return items;
}
