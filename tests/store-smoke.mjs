import assert from "node:assert/strict";
import vm from "node:vm";
const base = process.env.STORE_TEST_URL || "http://127.0.0.1:4330";
assert(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Solo se permiten pruebas locales.",
);
let cookies = "";
async function request(route, options = {}) {
  const response = await fetch(base + route, {
    ...options,
    redirect: "manual",
    headers: { Cookie: cookies, Origin: base, ...options.headers },
  });
  const set = response.headers.getSetCookie().map((x) => x.split(";")[0]);
  if (set.length) {
    const jar = new Map(
      cookies
        .split("; ")
        .filter(Boolean)
        .map((x) => [x.split("=")[0], x]),
    );
    set.forEach((x) => jar.set(x.split("=")[0], x));
    cookies = [...jar.values()].join("; ");
  }
  return response;
}
async function post(route, body) {
  const response = await request(route, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 200, route);
  const result = await response.json();
  assert.equal(result.ok, true, route);
  return result;
}
const initial = await request("/");
assert.equal(initial.status, 200);
assert.match(
  await initial.text(),
  /Cuaderno Pixel/,
  "Arranca primero tests/mock-store.mjs y compila con PUBLIC_WOOCOMMERCE_URL=http://127.0.0.1:4329.",
);
for (const route of [
  "/",
  "/tienda",
  "/tienda?search=Cuaderno",
  "/categoria/diseno",
  "/producto/producto-1",
  "/producto/producto-2",
  "/carrito",
  "/checkout",
  "/login",
  "/pago/error",
]) {
  const response = await request(route);
  assert.equal(response.status, 200, route);
  const html = await response.text();
  assert.match(html, /lang="es-CL"/, route);
  // Checkout and payment pages use a reduced header without navigation.
  const shell = /^\/(?:checkout|pago)/.test(route);
  assert.match(html, shell ? /checkout-shell-header/ : /shop-header/, route);
  assert.match(html, shell ? /checkout-shell-footer/ : /shop-footer/, route);
  assert.match(html, /button_wrap/, route);
  assert.doesNotMatch(html, /undefined is not|An error occurred/, route);
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (
      /application\/ld\+json|type="module"/.test(match[1]) ||
      !match[2].trim()
    )
      continue;
    new vm.Script(match[2], { filename: route });
  }
  if (route === "/login")
    assert.match(
      html,
      /type="submit"/,
      "Los manejadores del formulario localizan botones de envío explícitos.",
    );
  console.log("Página y scripts:", route);
}
assert.equal((await request("/producto/no-existe")).status, 404);
assert.equal((await request("/mi-cuenta")).status, 302);
assert.equal((await request("/registro")).status, 302);
const before = await (await request("/api/cart")).json();
for (const item of before.data.items)
  await post("/api/cart", { action: "remove", key: item.key });
const cart = await post("/api/cart", { action: "add", id: 1, quantity: 2 });
assert.equal(cart.data.items_count, 2);
const key = cart.data.items[0].key;
const updated = await post("/api/cart", { action: "update", key, quantity: 3 });
assert.equal(updated.data.items_count, 3);
const coupon = await post("/api/cart", {
  action: "coupon-apply",
  code: "PRUEBA",
});
assert.equal(coupon.data.coupons[0].code, "PRUEBA");
await post("/api/cart", { action: "coupon-remove", code: "PRUEBA" });
const knownEmail = await post("/api/auth/code/request", {
  email: "test@example.test",
  existing_only: true,
});
assert.equal(knownEmail.exists, true);
const newEmail = await post("/api/auth/code/request", {
  email: "new@example.test",
  existing_only: true,
});
assert.equal(newEmail.exists, false);
const invalidCode = await request("/api/auth/code/verify", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: "test@example.test", code: "000000" }),
});
assert.equal(invalidCode.status, 401);
await post("/api/auth/code/verify", {
  email: "test@example.test",
  code: "123456",
});
for (const route of [
  "/mi-cuenta",
  "/mi-cuenta/datos-personales",
  "/mi-cuenta/direccion",
  "/checkout?pay_order=123",
]) {
  const response = await request(route);
  assert.equal(response.status, 200, route);
  assert.match(await response.text(), /button_wrap/);
  console.log("Cuenta:", route);
}
const order = await request("/api/account/order?id=123");
assert.equal(order.status, 200);
const reviewed = await request("/api/reviews", {
  method: "POST",
  body: new URLSearchParams({
    product_id: "1",
    rating: "5",
    content: "Reseña local de prueba",
  }),
});
assert.equal(reviewed.status, 200);
await post("/api/cart", { action: "remove", key });
await post("/api/auth/logout", {});
console.log(
  "OK: rutas públicas y privadas, scripts, carrito, cupones, autenticación y reseñas con backend simulado.",
);
