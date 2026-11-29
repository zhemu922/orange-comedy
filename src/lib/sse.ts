export type ServerSentEventEmitter = (event: string, payload: Record<string, unknown>) => void;

export function createEventStream(
  run: (emit: ServerSentEventEmitter) => Promise<void>,
  fallbackError = "请求处理失败。",
) {
  const encoder = new TextEncoder();
  let disconnected = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit: ServerSentEventEmitter = (event, payload) => {
        if (disconnected) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`),
          );
        } catch {
          disconnected = true;
        }
      };

      void run(emit)
        .catch((error) => {
          emit("error", {
            error: error instanceof Error ? error.message : fallbackError,
          });
        })
        .finally(() => {
          if (disconnected) return;
          try {
            controller.close();
          } catch {
            disconnected = true;
          }
        });
    },
    cancel() {
      disconnected = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
