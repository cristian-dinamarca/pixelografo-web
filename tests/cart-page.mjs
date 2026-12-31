import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

// Isolated local origin: no real products, sessions, orders or payments.
let mode = 429;
let cartRequests = 0;
const origin = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  res.setHeader('Content-Type', 'application/json');
  if (path === '/wp-json/wc/store/v1/cart') {
    cartRequests++;
    res.statusCode = typeof mode === 'number' ? mode : 200;
    if (mode !== 200) return res.end(JSON.stringify(mode === 'invalid' ? {} : { message: 'Unavailable' }));
    return res.end(JSON.stringify({
      items_count: 1,
      items: [{ id: 1, key: 'test', name: 'Producto de prueba', quantity: 1,
        prices: { price: '1000' }, totals: { line_total: '1000' }, images: [] }],
      totals: { total_price: '1000', total_items: '1000', currency_minor_unit: 0, currency_symbol: '$' },
      coupons: [],
    }));
  }
  res.end(JSON.stringify(path.includes('/products') ? [] : {}));
});
await new Promise(resolve => origin.listen(0, '127.0.0.1', resolve));
const port = 4347;
const app = spawn(process.execPath, ['node_modules/astro/bin/astro.mjs', 'dev', '--ignore-lock', '--host', '127.0.0.1', '--port', String(port)], {
  env: { ...process.env, PUBLIC_WOOCOMMERCE_URL: `http://127.0.0.1:${origin.address().port}` },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
app.stdout.on('data', chunk => { logs += chunk; });
app.stderr.on('data', chunk => { logs += chunk; });
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (app.exitCode !== null) throw new Error(logs);
    try {
      await fetch(`http://127.0.0.1:${port}/favicon.ico`);
      ready = true;
      break;
    } catch { await delay(500); }
  }
  assert(ready, logs);
  for (const [scenario, status] of [[429, 429], [503, 503], ['invalid', 503], [200, 200]]) {
    mode = scenario;
    cartRequests = 0;
    const response = await fetch(`http://127.0.0.1:${port}/carrito`, {
      headers: { Cookie: 'wc_cart_token=existing-cart' },
    });
    const html = await response.text();
    assert.equal(response.status, status, html.slice(0, 300));
    assert.equal(cartRequests, 1, 'Only one origin cart read per page');
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.doesNotMatch(response.headers.get('set-cookie') || '', /wc_cart_token=;/);
    assert.match(html, /data-cart-attempted="true"/);
    if (scenario === 200) {
      assert.match(html, /Producto de prueba/);
      assert.match(html, /data-initial-cart=/);
    } else {
      assert.match(html, /Volver a intentar/);
      assert.doesNotMatch(html, /Tu carrito está vacío/);
    }
    console.log(`OK: origin ${scenario}, page ${status}, one cart request, session preserved`);
  }
  // Arrive with the pre-payment cookie and a populated origin cart. The first
  // response must already hydrate SideCart with zero items, without a reload.
  mode = 200;
  cartRequests = 0;
  const success = await fetch(`http://127.0.0.1:${port}/pago/exito?order_id=123`, {
    headers: { Cookie: 'wc_cart_token=existing-cart; wc_store_nonce=existing-nonce' },
  });
  const successHtml = await success.text();
  assert.equal(success.status, 200);
  assert.equal(cartRequests, 0, 'Success must not load the pre-payment cart');
  // The payment pages use the reduced checkout shell. If SideCart is ever added
  // back, it must hydrate from an explicit empty cart.
  const snapshot = successHtml.match(/data-initial-cart="([^"]*)"/);
  if (snapshot) {
    const cart = JSON.parse(snapshot[1].replaceAll('&quot;', '"').replaceAll('&#34;', '"').replaceAll('&amp;', '&'));
    assert.equal(cart.items_count, 0);
    assert.deepEqual(cart.items, []);
  }
  assert.doesNotMatch(successHtml, /confirmado por Webpay|Compra confirmada/, 'An unverified order must not be shown as paid');
  for (const badge of successHtml.matchAll(/<span[^>]*data-cart-count[^>]*>([\s\S]*?)<\/span>/g)) {
    assert.equal(badge[1].trim(), '0');
  }
  const cleared = success.headers.getSetCookie();
  for (const name of ['wc_cart_token', 'wc_store_nonce']) {
    const cookie = cleared.find(value => value.startsWith(`${name}=`));
    assert(cookie, `${name} must be cleared`);
    const expiry = cookie.match(/Expires=([^;]+)/i)?.[1];
    assert(expiry && Date.parse(expiry) < Date.now(), `${name} must expire immediately`);
  }
  assert.doesNotMatch(successHtml, /Producto de prueba/);
  console.log('OK: first success response resets cookies, header and SideCart snapshot without reading old cart');
} finally {
  app.kill('SIGTERM');
  await new Promise(resolve => origin.close(resolve));
}
