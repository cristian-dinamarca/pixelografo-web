import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transpileModule, ModuleKind } from 'typescript';

// Exercise the real Store API client with an origin cache keyed only by URL.
const retrySource = await readFile(new URL('../src/lib/retry-after.ts', import.meta.url), 'utf8');
const retryJs = transpileModule(retrySource, { compilerOptions: { module: ModuleKind.ESNext } }).outputText;
const retryUrl = `data:text/javascript;base64,${Buffer.from(retryJs).toString('base64')}`;
const source = (await readFile(new URL('../src/lib/woocommerce/client.ts', import.meta.url), 'utf8'))
  .replaceAll('import.meta.env.PUBLIC_WOOCOMMERCE_URL', JSON.stringify('https://store.test'))
  .replaceAll('import.meta.env.PROD', 'true')
  .replaceAll('../retry-after', retryUrl);
const { outputText } = transpileModule(source, { compilerOptions: { module: ModuleKind.ESNext } });
const { wcFetch } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const originalFetch = globalThis.fetch;
const cache = new Map();
const urls = [];
let fail = false;
const jar = (token) => {
  const values = new Map(token ? [['wc_cart_token', token]] : []);
  return {
    get: (key) => values.has(key) ? { value: values.get(key) } : undefined,
    set: (key, value) => values.set(key, value),
  };
};
globalThis.fetch = async (url, init) => {
  urls.push(url);
  const token = init.headers.get('Cart-Token') || 'new-cart';
  if (fail) return new Response(JSON.stringify({ message: 'Invalid session' }), {
    status: 403, headers: { 'Cart-Token': 'wrong-cart', Nonce: 'wrong-nonce' },
  });
  if (!cache.has(url)) cache.set(url, {
    body: JSON.stringify({ items: token === 'filled-cart' ? [{ id: 1 }] : [] }),
    token,
  });
  const cached = cache.get(url);
  return new Response(cached.body, { headers: { 'Cart-Token': cached.token, Nonce: 'valid-nonce' } });
};
try {
  await wcFetch('cart', {}, jar());
  const customer = jar('filled-cart');
  for (const path of ['cart', 'cart', 'checkout']) {
    const result = await wcFetch(path, {}, customer);
    assert.equal(result.data.items.length, 1, 'Origin cache must not replace the customer cart');
    assert.equal(customer.get('wc_cart_token').value, 'filled-cart');
  }
  assert.equal(new Set(urls).size, urls.length, 'Private GET URLs must be unique');
  fail = true;
  await assert.rejects(wcFetch('checkout', {}, customer), /Invalid session/);
  assert.equal(customer.get('wc_cart_token').value, 'filled-cart');
  assert.equal(customer.get('wc_store_nonce').value, 'valid-nonce');
  fail = false;
  const fresh = jar();
  await wcFetch('cart', {}, fresh);
  assert.equal(fresh.get('wc_cart_token').value, 'new-cart');
  await wcFetch('products', {}, jar());
  assert.equal(new URL(urls.at(-1)).search, '', 'Catalog URLs should remain cacheable');
  console.log('OK: cache isolation, session initialization and credentials preserved on errors.');
} finally {
  globalThis.fetch = originalFetch;
}
