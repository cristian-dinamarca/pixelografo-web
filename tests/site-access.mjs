import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const require = createRequire(import.meta.url);
function load(file, overrides = {}) {
  const exports = {};
  const { outputText } = ts.transpileModule(
    readFileSync(file, "utf8").replaceAll(
      "import.meta.env.PUBLIC_SITE_URL",
      '"https://pixelografo.cl"',
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  );
  vm.runInNewContext(outputText, {
    exports,
    require,
    Buffer,
    URL,
    Date,
    Map,
    Response,
    process,
    ...overrides,
  });
  return exports;
}
const access = load("src/lib/site-access.ts");
const password = "test-only-preview-password";
const now = 1800000000000;
const token = access.createAccessToken(password, now);
assert.ok(access.passwordMatches(password, password));
assert.equal(access.passwordMatches("incorrect", password), false);
assert.equal(access.passwordMatches("", ""), false);
assert.ok(access.hasSiteAccess(token, password, now));
assert.ok(
  access.hasSiteAccess(
    token,
    password,
    now + access.ACCESS_SECONDS * 1000 - 1000,
  ),
);
assert.equal(
  access.hasSiteAccess(token, password, now + access.ACCESS_SECONDS * 1000),
  false,
);
assert.equal(access.hasSiteAccess(token, password + "-changed", now), false);
assert.equal(access.hasSiteAccess(token + "x", password, now), false);
assert.equal(access.hasSiteAccess(undefined, password, now), false);
assert.equal(
  access.hasSiteAccess(token.replace(/^v1/, "v2"), password, now),
  false,
);
assert.equal(
  access.hasSiteAccess("v1.9999999999.invalid", password, now),
  false,
);
for (const value of [
  "//evil.example",
  "/\\evil.example",
  "https://evil.example",
  "/acceso",
  "/acceso/",
  "/\nevil.example",
]) {
  assert.equal(access.safeReturnPath(value), "/");
  assert.equal(access.safeReturnPath(value, "/mi-cuenta"), "/mi-cuenta");
}
assert.equal(
  access.safeReturnPath("/tienda?category=dibujo"),
  "/tienda?category=dibujo",
);
for (let i = 0; i < 10; i++) access.recordAccessFailure("client", now);
assert.equal(access.accessRetryAfter("client", now), 900);
assert.equal(access.accessRetryAfter("client", now + 900000), 0);
access.recordAccessFailure("client", now);
access.clearAccessFailures("client");
assert.equal(access.accessRetryAfter("client", now), 0);

// Unauthorized requests stop before customer/cart or route handlers are called.
let handlerCalls = 0;
const { onRequest } = load("src/middleware.ts", {
  require(name) {
    if (name === "astro:middleware") return { defineMiddleware: (fn) => fn };
    if (name === "@/lib/site-access") return access;
    if (name === "@/lib/auth/session")
      return {
        me: () => {
          throw new Error("Authentication must not run");
        },
      };
    if (name === "@/lib/woocommerce/cart")
      return {
        getCart: () => {
          throw new Error("Cart must not run");
        },
      };
    if (name === "@/lib/privacy-security")
      return { isCrossSiteMutation: () => false };
    return require(name);
  },
});
// Gate checks happen before route handlers and WooCommerce calls.
const previous = process.env.SITE_ACCESS_PASSWORD;
const previousEnabled = process.env.SITE_ACCESS_ENABLED;
process.env.SITE_ACCESS_PASSWORD = password;
process.env.SITE_ACCESS_ENABLED = "true";
try {
  for (const path of [
    "/",
    "/tienda",
    "/producto/prueba",
    "/checkout",
    "/favoritos",
    "/_server-islands/test",
  ]) {
    const url = new URL(path, "https://pixelografo.cl");
    const response = await onRequest(
      { url, cookies: { get: () => undefined } },
      () => {
        handlerCalls++;
      },
    );
    assert.equal(response.status, 303);
    assert.ok(response.headers.get("location").startsWith("/acceso?next="));
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  const response = await onRequest(
    {
      url: new URL("https://pixelografo.cl/api/cart"),
      cookies: { get: () => undefined },
    },
    () => {
      handlerCalls++;
    },
  );
  assert.equal(response.status, 401);
  assert.equal(handlerCalls, 0);
  for (const path of ["/api/health", "/acceso", "/ayuda"]) {
    const valid =
      path === "/ayuda"
        ? { value: access.createAccessToken(password) }
        : undefined;
    const url = new URL(path, "https://pixelografo.cl");
    const response = await onRequest(
      { url, request: new Request(url), cookies: { get: () => valid } },
      async () => new Response("ok"),
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  // Turning the gate off keeps the saved password but makes routes public.
  process.env.SITE_ACCESS_ENABLED = "false";
  for (const path of ["/ayuda", "/api/cart"]) {
    const url = new URL(path, "https://pixelografo.cl");
    const response = await onRequest(
      { url, request: new Request(url), cookies: { get: () => undefined } },
      async () => new Response("public"),
    );
    assert.equal(response.status, 200);
  }
  assert.equal(access.siteAccessIsEnabled(password), false);
  process.env.SITE_ACCESS_ENABLED = "true";
  assert.equal(access.siteAccessIsEnabled(password), true);
  const lockedUrl = new URL("https://pixelografo.cl/ayuda");
  const locked = await onRequest(
    { url: lockedUrl, cookies: { get: () => undefined } },
    async () => new Response("must remain private"),
  );
  assert.equal(locked.status, 303);
  delete process.env.SITE_ACCESS_ENABLED;
  assert.equal(access.siteAccessIsEnabled(password), false);
  delete process.env.SITE_ACCESS_PASSWORD;
  const url = new URL("https://pixelografo.cl/ayuda");
  const publicResponse = await onRequest(
    { url, request: new Request(url), cookies: { get: () => undefined } },
    async () => new Response("public"),
  );
  assert.equal(publicResponse.status, 200);
} finally {
  if (previous === undefined) delete process.env.SITE_ACCESS_PASSWORD;
  else process.env.SITE_ACCESS_PASSWORD = previous;
  if (previousEnabled === undefined) delete process.env.SITE_ACCESS_ENABLED;
  else process.env.SITE_ACCESS_ENABLED = previousEnabled;
}
console.log(
  "Acceso privado: contraseña, cookie de 30 días, revocación, límite de intentos y bloqueo de rutas OK",
);
