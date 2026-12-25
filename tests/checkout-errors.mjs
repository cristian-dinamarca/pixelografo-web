import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transpileModule, ModuleKind } from "typescript";
const dataUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
async function loadUrl(path, imports = {}) {
  let source = await readFile(new URL(path, import.meta.url), "utf8");
  for (const [specifier, url] of Object.entries(imports))
    source = source.replaceAll(specifier, url);
  return dataUrl(
    transpileModule(source, { compilerOptions: { module: ModuleKind.ESNext } })
      .outputText,
  );
}
const retry = await loadUrl("../src/lib/retry-after.ts");
const { checkoutResponseError, friendlyCheckoutError } = await import(
  await loadUrl("../src/lib/checkout-error.ts", { "./retry-after": retry })
);
const wc = dataUrl(`
export const state = { mode: 'limited', calls: 0 };
export async function processCheckout() {
  state.calls++;
  if (state.mode === 'limited') throw Object.assign(new Error('HTTP 429'), {status:429, retryAfter:120});
  return {order_id:123, order_key:'test-key', payment_result:{redirect_url:'https://payment.test/'}};
}
export async function saveOrderFiscalData() {
  if (state.mode === 'fiscal') throw Object.assign(new Error('HTTP 429'), {status:429, retryAfter:90});
}
export const getCheckout = async () => ({});
export const updateCheckout = async () => ({});
`);
const auth = dataUrl("export const claimOrder = async () => null;");
const { state } = await import(wc);
const { POST } = await import(
  await loadUrl("../src/pages/api/checkout.ts", {
    "../../lib/woocommerce/checkout": wc,
    "../../lib/auth/session": auth,
  })
);
const ctx = () => ({
  request: new Request("http://localhost/api/checkout", {
    method: "POST",
    body: JSON.stringify({ payment_method: "test" }),
  }),
});
for (const mode of ["limited", "fiscal", "success"]) {
  state.mode = mode;
  const before = state.calls;
  const response = await POST(ctx());
  const result = await response.json();
  assert.equal(state.calls, before + 1, "Never retry payment automatically");
  if (mode === "success") {
    assert.equal(response.status, 200);
    assert.equal(
      result.data.payment_result.redirect_url,
      "https://payment.test/",
    );
  } else {
    assert.equal(response.status, 429);
    assert.equal(
      response.headers.get("Retry-After"),
      mode === "limited" ? "120" : "90",
    );
    const error = checkoutResponseError(response, result, "checkout");
    assert.match(friendlyCheckoutError(error), /limitando temporalmente/);
    assert.equal(result.stage, mode === "limited" ? "checkout" : "fiscal-data");
    if (mode === "fiscal")
      assert.deepEqual(result.order, { id: 123, key: "test-key" });
    else assert.equal(result.order, undefined);
  }
}
assert.match(
  friendlyCheckoutError(new Error("Ingresa un RUT válido.")),
  /RUT válido/,
);
assert.match(
  friendlyCheckoutError(
    checkoutResponseError(
      new Response("", { status: 503 }),
      {},
      "customer-data",
    ),
  ),
  /pago aún no se ha iniciado/,
);
console.log(
  "OK: payment limits, Retry-After, failure stage and existing-order recovery; no real payments.",
);
