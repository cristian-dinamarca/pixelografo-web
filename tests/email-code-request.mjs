import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transpileModule, ModuleKind } from "typescript";

async function moduleUrl(path, imports = {}) {
  let source = await readFile(new URL(path, import.meta.url), "utf8");
  source = source.replaceAll(
    "import.meta.env.PUBLIC_WOOCOMMERCE_URL",
    '"https://wordpress.test"',
  );
  for (const [specifier, url] of Object.entries(imports))
    source = source.replaceAll(specifier, url);
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.ESNext },
  });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`;
}
const retryUrl = await moduleUrl("../src/lib/retry-after.ts");
const { createEmailCodeRequester } = await import(
  await moduleUrl("../src/lib/auth/email-code-request.ts", {
    "../retry-after": retryUrl,
  })
);
const { retryAfterSeconds } = await import(retryUrl);
let now = 1_000_000;
let calls = 0;
let finish;
const send = createEmailCodeRequester(
  () => {
    calls++;
    return new Promise((resolve) => {
      finish = resolve;
    });
  },
  () => now,
);
const first = send("test@example.test", true);
const duplicate = send("TEST@example.test", true);
assert.equal(first, duplicate, "Concurrent blur events must share one request");
assert.equal(calls, 1);
finish(new Response(JSON.stringify({ ok: true, exists: true })));
assert.equal((await first).exists, true);
assert.equal((await send("test@example.test", true)).exists, true);
assert.equal(calls, 1, "Repeated account checks must not resend codes");
await assert.rejects(send("test@example.test"), /Espera 60 segundos/);
now += 61_000;
const resend = send("test@example.test");
assert.equal(calls, 2);
finish(new Response(JSON.stringify({ ok: true })));
await resend;

let limitedCalls = 0;
const limited = createEmailCodeRequester(
  async () => {
    limitedCalls++;
    return new Response("", { status: 429, headers: { "Retry-After": "120" } });
  },
  () => now,
);
await assert.rejects(limited("test@example.test", true), /Espera 120 segundos/);
now += 30_000;
await assert.rejects(
  limited("another@example.test", true),
  /Espera 90 segundos/,
);
assert.equal(
  limitedCalls,
  1,
  "Do not retry the upstream limit on blur or email changes",
);
now += 91_000;
await assert.rejects(limited("test@example.test", true), /Espera 120 segundos/);
assert.equal(limitedCalls, 2, "Allow retry once the cooldown expires");
assert.equal(retryAfterSeconds("invalid"), 60);
assert.equal(
  retryAfterSeconds(new Date(now + 120_000).toUTCString(), now),
  120,
);

const sessionUrl = await moduleUrl("../src/lib/auth/session.ts", {
  "../retry-after": retryUrl,
});
const { POST } = await import(
  await moduleUrl("../src/pages/api/auth/code/request.ts", {
    "../../../../lib/auth/session": sessionUrl,
    "../../../../lib/rate-limit": await moduleUrl("../src/lib/rate-limit.ts"),
  })
);
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async () =>
    new Response("Too many requests", {
      status: 429,
      headers: { "Retry-After": "90" },
    });
  const response = await POST({
    clientAddress: "192.0.2.1",
    request: new Request("http://localhost/api/auth/code/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.test", existing_only: true }),
    }),
  });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "90");
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  const result = await response.json();
  assert.equal(result.ok, false);
  assert.equal(
    result.exists,
    undefined,
    "A limit must never be reported as a nonexistent account",
  );
  assert.match(result.error, /temporalmente limitada/);

  let upstream = 0;
  globalThis.fetch = async () => {
    upstream++;
    return Response.json({ success: true, exists: false });
  };
  const ask = (clientAddress) =>
    POST({
      clientAddress,
      request: new Request("http://localhost/api/auth/code/request", {
        method: "POST",
        body: JSON.stringify({ email: "test@example.test" }),
      }),
    });
  for (let i = 0; i < 20; i++)
    assert.equal((await ask("192.0.2.2")).status, 200);
  const blocked = await ask("192.0.2.2");
  assert.equal(blocked.status, 429);
  assert(Number(blocked.headers.get("Retry-After")) > 0);
  assert.equal(upstream, 20, "A limited visitor must not reach WordPress");
  assert.equal(
    (await ask("192.0.2.3")).status,
    200,
    "One visitor must not block the others",
  );
} finally {
  globalThis.fetch = originalFetch;
}
console.log(
  "OK: duplicate requests, resend cooldown, Retry-After, error propagation and recovery; no real emails sent.",
);
