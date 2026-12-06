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

test("client disconnect stops further emits but still lets run finish persistence work", async () => {
  let resolveWork;
  const work = new Promise((resolve) => {
    resolveWork = resolve;
  });
  const persisted = [];

  const response = createEventStream(async (emit) => {
    emit("progress", { stage: "before-disconnect" });
    await work;
    persisted.push("assistant-saved");
    emit("result", { result: { reply: "should-not-reach-client" } });
    emit("done", {});
  });

  const reader = response.body.getReader();
  const first = await reader.read();
  assert.equal(first.done, false);
  assert.match(Buffer.from(first.value).toString("utf8"), /before-disconnect/);
  await reader.cancel();

  resolveWork();
  await work;
  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.deepEqual(persisted, ["assistant-saved"]);
  const afterCancel = await reader.read();
  assert.equal(afterCancel.done, true);
});
