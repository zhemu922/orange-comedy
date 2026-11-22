import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import {
  comfyVideoConfigured,
  ffmpegAvailable,
  imageProviderConfigured,
  videoModelConfigured,
} from "@/lib/media";
import { isTextProviderConfigured } from "@/lib/agents";
import { listModelProfiles } from "@/lib/model-settings";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const engines = { comfyui: comfyVideoConfigured(), model: videoModelConfigured() };
  return NextResponse.json({
    ok: true,
    providers: {
      text: isTextProviderConfigured(),
      image: imageProviderConfigured(),
      video: engines.comfyui || engines.model,
      ffmpeg: await ffmpegAvailable(),
      videoEngines: engines,
    },
    models: listModelProfiles(),
  });
}
