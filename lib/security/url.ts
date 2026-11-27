import "server-only";
import dns from "node:dns";
import net from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { config } from "@/lib/config";

export class UnsafeUrlError extends Error {
  status = 400;
}

const BLOCKED_HOST_SUFFIXES = [".local", ".localhost", ".internal", ".lan", ".home", ".corp", ".intranet"];

/** Normalises and validates a user supplied website URL. Throws UnsafeUrlError on rejection. */
export function normalizeWebsiteUrl(input: string): URL {
  const raw = (input || "").trim();
  if (!raw) throw new UnsafeUrlError("Please enter your website address.");
  if (raw.length > 2048) throw new UnsafeUrlError("That URL is too long.");

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new UnsafeUrlError("That doesn't look like a valid website address.");
  }
  assertPublicUrl(url);
  url.hash = "";
  return url;
}

export function assertPublicUrl(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new UnsafeUrlError("Only http and https websites are supported.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed.");
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new UnsafeUrlError("Custom ports are not supported.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new UnsafeUrlError("Private network addresses are not allowed.");
    return;
  }
  if (!host.includes(".") || host === "localhost" || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new UnsafeUrlError("Please use your public website address (for example yourbrand.com).");
  }
  if (!/^[a-z0-9.-]+$/.test(host) || !/\.[a-z]{2,}$|\.xn--[a-z0-9-]+$/.test(host)) {
    throw new UnsafeUrlError("That doesn't look like a valid domain name.");
  }
}

function ipv4ToInt(ip: string) {
  return ip.split(".").reduce((acc, oct) => (acc << 8) + Number(oct), 0) >>> 0;
}

const V4_BLOCKS: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

export function isPrivateAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const n = ipv4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/) || lower.match(/^64:ff9b::(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    if (lower.startsWith("::ffff:")) return true; // hex-encoded mapped address: refuse
    if (lower === "::" || lower === "::1") return true;
    const first = Number.parseInt(lower.split(":")[0] || "0", 16);
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return true; // multicast
    if (lower.startsWith("2001:db8") || lower.startsWith("2001:0db8")) return true;
    return false;
  }
  return true;
}

/**
 * DNS lookup that refuses private addresses. Used at connect time, so DNS rebinding
 * between validation and connection cannot reach internal services.
 */
const safeLookup: typeof dns.lookup = ((hostname: string, options: dns.LookupOptions, callback: (...args: unknown[]) => void) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = addresses as dns.LookupAddress[];
    const bad = list.find((a) => isPrivateAddress(a.address));
    if (bad || list.length === 0) {
      return callback(new UnsafeUrlError("This website resolves to a private network address."));
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}) as typeof dns.lookup;

const agent = new Agent({
  connect: { lookup: safeLookup, timeout: 8000 },
  headersTimeout: 10000,
  bodyTimeout: 15000,
});

export type SafeResponse = {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
};

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

/**
 * Fetch a public URL with SSRF protection: protocol/host validation, private-IP blocking at
 * connect time, manual redirect validation, timeouts and a hard response size cap.
 */
export async function safeFetch(
  input: string | URL,
  opts: { accept?: string; maxBytes?: number; timeoutMs?: number; allowTypes?: RegExp; truncate?: boolean } = {},
): Promise<SafeResponse> {
  let url = typeof input === "string" ? new URL(input) : input;
  const maxBytes = opts.maxBytes ?? config.crawl.maxBytes;
  const timeoutMs = opts.timeoutMs ?? config.crawl.timeoutMs;

  for (let hop = 0; hop < 6; hop++) {
    assertPublicUrl(url);
    const res = await undiciFetch(url, {
      dispatcher: agent,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "user-agent": UA,
        accept: opts.accept ?? "text/html,application/xhtml+xml,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.9",
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) throw new Error(`Redirect without location from ${url}`);
      url = new URL(location, url);
      continue;
    }

    const contentType = res.headers.get("content-type") || "";
    if (opts.allowTypes && !opts.allowTypes.test(contentType)) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`Unexpected content type "${contentType}" for ${url}`);
    }
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > maxBytes && !opts.truncate) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`Response too large (${declared} bytes) for ${url}`);
    }

    const chunks: Buffer[] = [];
    let total = 0;
    if (res.body) {
      for await (const chunk of res.body) {
        const buf = Buffer.from(chunk as Uint8Array);
        total += buf.length;
        if (total > maxBytes) {
          if (!opts.truncate) throw new Error(`Response exceeded ${maxBytes} bytes for ${url}`);
          chunks.push(buf.subarray(0, buf.length - (total - maxBytes)));
          await res.body.cancel().catch(() => {});
          break;
        }
        chunks.push(buf);
      }
    }
    return { url: url.toString(), status: res.status, contentType, body: Buffer.concat(chunks) };
  }
  throw new Error("Too many redirects");
}
