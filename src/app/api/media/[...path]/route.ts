import { authorizeApiRequest } from "@/lib/access-auth";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { safeMediaPath } from "@/lib/database";

export const runtime = "nodejs";

const contentTypes: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  gif: "image/gif",
};

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { path } = await context.params;
  const relativePath = path.map((part) => decodeURIComponent(part)).join("/");
  if (!relativePath.startsWith("generated/"))
    return NextResponse.json({ error: "无效的媒体路径" }, { status: 400 });
  let absolutePath: string;
  try {
    absolutePath = safeMediaPath(relativePath);
  } catch {
    return NextResponse.json({ error: "无效的媒体路径" }, { status: 400 });
  }
  try {
    const info = await stat(absolutePath);
    const ext = absolutePath.split(".").pop()?.toLowerCase() ?? "";
    const type = contentTypes[ext];
    if (!type || !info.isFile()) return NextResponse.json({ error: "媒体不存在" }, { status: 404 });
    const range = request.headers.get("range");
    const headers = new Headers({
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    });
    if (range && type.startsWith("video/")) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = Math.min(match[2] ? Number(match[2]) : info.size - 1, info.size - 1);
        if (start <= end) {
          const stream = createReadStream(absolutePath, { start, end });
          headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`);
          headers.set("Content-Length", String(end - start + 1));
          return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
            status: 206,
            headers,
          });
        }
      }
    }
    headers.set("Content-Length", String(info.size));
    return new Response(
      Readable.toWeb(createReadStream(absolutePath)) as ReadableStream<Uint8Array>,
      { headers },
    );
  } catch {
    return NextResponse.json({ error: "媒体不存在" }, { status: 404 });
  }
}
