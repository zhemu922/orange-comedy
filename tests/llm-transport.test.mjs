import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { streamWithCompatibilityFallback } = await loadTypeScriptModule("src/lib/llm-transport.ts");
const endpoint = new URL("https://local-test.invalid/v1/chat/completions");
const profile = { model: "local-stub", apiKey: "test-only-key" };

function setup(context, respond) {
  const requests = [],
    reconnects = [],
    resets = [];
  const originalSetTimeout = globalThis.setTimeout;
  context.mock.method(globalThis, "setTimeout", (callback, delay, ...args) =>
    originalSetTimeout(callback, delay >= 800 && delay <= 4_000 ? 0 : delay, ...args),
  );
  context.mock.method(globalThis, "fetch", async (_, options) => {
    requests.push(JSON.parse(options.body));
    return respond(requests.length, options);
  });
  return {
    requests,
    reconnects,
    resets,
    run: (timeouts) =>
      streamWithCompatibilityFallback(
        endpoint,
        profile,
        [],
        {
          onReconnect: (event) => reconnects.push(event),
          onResetText: () => resets.push(true),
        },
        [],
        "local-test",
        timeouts,
      ),
  };
}

function complete() {
  return new Response(
    'data: {"choices":[{"delta":{"content":"完成"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    {
      headers: { "Content-Type": "text/event-stream" },
    },
  );
}

for (const status of [503, 524]) {
  test(`HTTP ${status} stops after five reconnects without an extra JSON request`, async (context) => {
    const f = setup(context, () => new Response("temporarily unavailable", { status }));
    await assert.rejects(f.run(), /自动重连 5 次后仍失败/);
    assert.equal(f.requests.length, 6);
    assert.ok(f.requests.every((request) => request.stream === true));
    assert.deepEqual(
      f.reconnects.map(({ attempt }) => attempt),
      [1, 2, 3, 4, 5],
    );
    assert.ok(f.reconnects.every(({ maxAttempts }) => maxAttempts === 5));
    assert.equal(f.resets.length, 5);
  });
}

test("a successful fifth reconnect returns the actual result", async (context) => {
  const f = setup(context, (attempt) =>
    attempt <= 5 ? new Response("temporarily unavailable", { status: 503 }) : complete(),
  );
  assert.equal((await f.run()).content, "完成");
  assert.equal(f.requests.length, 6);
  assert.equal(f.reconnects.length, 5);
});

test("authentication errors stop immediately rather than retrying", async (context) => {
  const f = setup(context, () => new Response("unauthorized", { status: 401 }));
  await assert.rejects(f.run(), /401/);
  assert.equal(f.requests.length, 1);
  assert.equal(f.reconnects.length, 0);
});

test("explicitly unsupported streaming still permits the JSON compatibility request", async (context) => {
  const f = setup(context, (attempt) =>
    attempt === 1
      ? new Response("stream not supported", { status: 400 })
      : Response.json({ choices: [{ message: { content: "兼容响应" } }] }),
  );
  assert.equal((await f.run()).content, "兼容响应");
  assert.deepEqual(
    f.requests.map(({ stream }) => stream),
    [true, false],
  );
  assert.equal(f.reconnects.length, 0);
});

test("inactivity deadlines share the same five-reconnect limit", async (context) => {
  const keepAlive = setInterval(() => {}, 100);
  try {
    const f = setup(
      context,
      (_, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
    );
    await assert.rejects(
      f.run({ firstEventTimeoutMs: 2, idleTimeoutMs: 2 }),
      /自动重连 5 次后仍失败/,
    );
    assert.equal(f.requests.length, 6);
    assert.equal(f.reconnects.length, 5);
  } finally {
    clearInterval(keepAlive);
  }
});
