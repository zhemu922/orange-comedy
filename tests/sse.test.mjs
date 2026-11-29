import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { createEventStream } = await loadTypeScriptModule("src/lib/sse.ts");

async function readStream(response) {
  const reader = response.body.getReader();
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString("utf8");
}

test("shared SSE response emits named JSON events and closes", async () => {
  const response = createEventStream(async (emit) => {
    emit("progress", { stage: "story", percent: 25 });
    emit("done", {});
  });

  assert.equal(response.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.equal(
    await readStream(response),
    'event: progress\ndata: {"stage":"story","percent":25}\n\nevent: done\ndata: {}\n\n',
  );
});

test("shared SSE response converts thrown errors to an error event", async () => {
  const response = createEventStream(async () => {
    throw new Error("上游连接中断");
  });

  assert.match(await readStream(response), /event: error\ndata: \{"error":"上游连接中断"\}/);
});
