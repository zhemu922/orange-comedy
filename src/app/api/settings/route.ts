import { authorizeApiRequest } from "@/lib/access-auth";
import { recordErrorLog } from "@/lib/error-logs";
import { saveVideoProviderSettings } from "@/lib/model-settings";
import { parseSettingsCommand, parseVideoProviderInput } from "@/lib/request-validation";
import { SettingsOperationError } from "@/server/settings/settings-error";
import { executeSettingsCommand, readSettings } from "@/server/settings/settings-service";

export const runtime = "nodejs";

function failure(error: unknown, module: string, action: string) {
  const message = error instanceof Error ? error.message : "设置操作失败";
  const status = error instanceof SettingsOperationError ? error.status : 400;
  recordErrorLog({ module, action, error: message });
  return Response.json(
    {
      error: message,
      ...(error instanceof SettingsOperationError ? { code: error.code, kind: error.kind } : {}),
    },
    { status },
  );
}

export async function GET(request: Request) {
  const auth = authorizeApiRequest(request);
  if (auth) return auth;
  return Response.json(readSettings());
}

export async function POST(request: Request) {
  const auth = authorizeApiRequest(request);
  if (auth) return auth;
  const parsed = parseSettingsCommand(await request.json().catch(() => null));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  try {
    return Response.json(await executeSettingsCommand(parsed.data));
  } catch (error) {
    return failure(error, "模型设置", parsed.data.action);
  }
}

export async function PATCH(request: Request) {
  const auth = authorizeApiRequest(request);
  if (auth) return auth;
  const parsed = parseVideoProviderInput(await request.json().catch(() => null));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  try {
    return Response.json({ video: saveVideoProviderSettings(parsed.data) });
  } catch (error) {
    return failure(error, "ComfyUI 设置", "save-video-provider");
  }
}
