import "server-only";

import { lookup, type LookupAddress, type LookupOptions } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";

type PublicResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
};
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (family === 6) {
    const normalized = address.toLowerCase().split("%", 1)[0];
    if (normalized.startsWith("::ffff:")) {
      const mappedIpv4 = normalized.slice(7);
      return isIP(mappedIpv4) === 4 && isPublicAddress(mappedIpv4);
    }
    // Globally routable unicast IPv6 addresses currently occupy 2000::/3.
    return (
      (normalized.startsWith("2") || normalized.startsWith("3")) &&
      !normalized.startsWith("2001:db8:")
    );
  }
  return false;
}

async function resolvePublicHost(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("出于安全考虑，网页抓取不允许访问本机或内网地址。");
  }
  const family = isIP(host);
  const addresses: LookupAddress[] = family
    ? [{ address: host, family }]
    : await new Promise<LookupAddress[]>((resolve, reject) => {
        lookup(host, { all: true, verbatim: true }, (error, entries) => {
          if (error) reject(error);
          else resolve(entries);
        });
      });
  if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) {
    throw new Error("该网站解析到了非公网地址，已阻止抓取。");
  }
  return addresses[0];
}

export async function fetchPublic(
  url: URL,
  redirects = 0,
  acceptedStatuses: number[] = [],
): Promise<PublicResponse> {
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !["", "80", "443"].includes(url.port)
  ) {
    throw new Error("只支持抓取标准 HTTP/HTTPS 公网页面。");
  }
  const destination = await resolvePublicHost(url.hostname);
  const transport = url.protocol === "https:" ? httpsRequest : httpRequest;
  const pinnedLookup = ((
    _: string,
    options: LookupOptions,
    callback: (
      error: NodeJS.ErrnoException | null,
      address: string | LookupAddress[],
      family?: number,
    ) => void,
  ) => {
    if (options.all) callback(null, [destination]);
    else callback(null, destination.address, destination.family);
  }) as LookupFunction;

  const response = await new Promise<PublicResponse>((resolve, reject) => {
    let settled = false;
    const request = transport(
      url,
      {
        method: "GET",
        headers: {
          "User-Agent": "OrangeComedyResearch/1.0 (+public creative research)",
          Accept: "text/html,application/xhtml+xml,application/rss+xml,text/plain;q=0.9,*/*;q=0.4",
          "Accept-Encoding": "identity",
        },
        lookup: pinnedLookup,
        agent: url.protocol === "https:" ? undefined : undefined,
      },
      (incoming) => {
        const status = incoming.statusCode ?? 0;
        const headers = incoming.headers;
        if ([301, 302, 303, 307, 308].includes(status)) {
          incoming.resume();
          settled = true;
          resolve({ status, headers, body: Buffer.alloc(0) });
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        incoming.on("data", (chunk: Buffer | string) => {
          const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += data.length;
          if (size > 1_500_000) {
            incoming.destroy(new Error("网页内容超过 1.5 MB，已停止抓取。"));
            return;
          }
          chunks.push(data);
        });
        incoming.on("end", () => {
          if (settled) return;
          settled = true;
          resolve({ status, headers, body: Buffer.concat(chunks) });
        });
        incoming.on("error", (error) => {
          if (!settled) {
            settled = true;
            reject(error);
          }
        });
      },
    );
    request.setTimeout(12_000, () => request.destroy(new Error("抓取网页超时（12 秒）。")));
    request.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    request.end();
  });

  const location = response.headers.location;
  if ([301, 302, 303, 307, 308].includes(response.status) && typeof location === "string") {
    if (redirects >= 3) throw new Error("网页重定向次数过多，已停止抓取。");
    return fetchPublic(new URL(location, url), redirects + 1, acceptedStatuses);
  }
  if (
    (response.status < 200 || response.status >= 300) &&
    !acceptedStatuses.includes(response.status)
  )
    throw new Error(`网页返回 HTTP ${response.status}，无法读取。`);
  return response;
}
