import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";

const source = readFileSync(
  new URL(
    "../src/components/utility/PixelPageTransition.astro",
    import.meta.url,
  ),
  "utf8",
).match(/<script is:inline>([\s\S]*?)<\/script>/)[1];
const key = "pixel-page-transition-plan";
const transition = (failed = false) => ({
  callbacks: [],
  ready: failed ? Promise.reject(new Error("TimeoutError")) : Promise.resolve(),
  get finished() {
    return { then: (callback) => this.callbacks.push(callback) };
  },
  skipTransition() {
    this.skipped = true;
  },
  finish() {
    this.callbacks.forEach((callback) => callback());
  },
});
function page(storage, reduced = false, navigationType = "navigate") {
  const events = {},
    head = [],
    body = [],
    fallback = [];
  const element = () => ({
    children: [],
    removed: false,
    style: {},
    append(child) {
      this.children.push(child);
    },
    remove() {
      this.removed = true;
    },
    setAttribute() {},
  });
  const document = {
    title: "Destino | Punto Pixel",
    dispatchEvent() {},
    documentElement: { clientWidth: 1280, dataset: {} },
    head: { append: (child) => head.push(child) },
    body: { append: (child) => body.push(child) },
    createElement: element,
    createDocumentFragment: element,
    addEventListener: (name, callback) => {
      events[name] = callback;
    },
    startViewTransition(callback) {
      callback();
      const effect = transition();
      fallback.push(effect);
      return effect;
    },
  };
  vm.runInNewContext(source, {
    document,
    window: { innerHeight: 720 },
    location: new URL("https://example.com/destino"),
    URL,
    Event,
    Date,
    JSON,
    Math,
    performance: { getEntriesByType: () => [{ type: navigationType }] },
    matchMedia: () => ({ matches: reduced }),
    addEventListener: (name, callback) => {
      events[name] = callback;
    },
    sessionStorage: {
      getItem: (name) => storage.get(name),
      setItem: (name, value) => storage.set(name, value),
      removeItem: (name) => storage.delete(name),
    },
  });
  return { events, head, body, fallback };
}

test("first click saves a plan even if the browser skips the cross-document effect", () => {
  const storage = new Map(),
    outgoing = page(storage);
  const link = {
    href: "https://example.com/destino",
    target: "",
    hasAttribute: () => false,
  };
  outgoing.events.click({ button: 0, target: { closest: () => link } });
  assert(storage.has(key));
  outgoing.events.pageswap({ viewTransition: null });
  const incoming = page(storage);
  incoming.events.pagereveal({ viewTransition: null });
  assert.equal(incoming.fallback.length, 1);
  assert.equal(incoming.body[0].children[0].children.length, 24);
  assert.equal(incoming.body[1].textContent, "Destino");
  assert.equal(storage.size, 0);
  incoming.fallback[0].finish();
  assert(incoming.body.every((element) => element.removed));
});

test("outgoing completion cannot discard a plan before destination activation", () => {
  const storage = new Map(),
    outgoing = page(storage),
    native = transition();
  outgoing.events.pageswap({
    viewTransition: native,
    activation: { navigationType: "traverse" },
  });
  native.finish();
  assert(storage.has(key));
  const incoming = page(storage);
  incoming.events.pagereveal({ viewTransition: transition() });
  assert.equal(incoming.fallback.length, 0);
  assert(incoming.head.at(-1).textContent.includes("pixel-page-block-11"));
  incoming.events.pageshow({ persisted: true });
  assert(!incoming.head.at(-1).removed);
});

test("native ready failure plays one complete fallback", async () => {
  const storage = new Map();
  page(storage).events.pageswap({
    viewTransition: null,
    activation: { navigationType: "traverse" },
  });
  const incoming = page(storage),
    native = transition(true);
  incoming.events.pagereveal({ viewTransition: native });
  await Promise.resolve();
  assert.equal(incoming.fallback.length, 1);
  native.finish();
  assert(!incoming.body.at(-1).removed);
});

test("direct visits and reduced motion do not play fallback", () => {
  const direct = page(new Map());
  direct.events.pagereveal({ viewTransition: null });
  assert.equal(direct.fallback.length, 0);
  const storage = new Map();
  page(storage).events.pageswap({
    viewTransition: null,
    activation: { navigationType: "traverse" },
  });
  const reduced = page(storage, true);
  reduced.events.pagereveal({ viewTransition: null });
  assert.equal(reduced.fallback.length, 0);
});

test("opening the home page from the address bar never seeds an arrival effect", () => {
  const storage = new Map(),
    outgoing = page(storage);
  outgoing.events.pageswap({
    viewTransition: null,
    activation: { navigationType: "push" },
  });
  assert.equal(storage.size, 0);
  const home = page(storage);
  home.events.pagereveal({ viewTransition: null });
  assert.equal(home.fallback.length, 0);
  assert.equal(home.body.length, 0);
});

test("reload discards a leftover link plan without playing the animation", () => {
  const storage = new Map();
  page(storage).events.pageswap({
    viewTransition: null,
    activation: { navigationType: "traverse" },
  });
  const reloaded = page(storage, false, "reload");
  reloaded.events.pagereveal({ viewTransition: null });
  assert.equal(reloaded.fallback.length, 0);
  assert.equal(storage.size, 0);
});

test("explicit same-page link clicks still animate when classified as a reload", () => {
  const storage = new Map(),
    outgoing = page(storage);
  const link = {
    href: "https://example.com/destino",
    target: "",
    hasAttribute: () => false,
  };
  outgoing.events.click({ button: 0, target: { closest: () => link } });
  outgoing.events.pageswap({
    viewTransition: null,
    activation: { navigationType: "reload" },
  });
  const incoming = page(storage, false, "reload");
  incoming.events.pagereveal({ viewTransition: null });
  assert.equal(incoming.fallback.length, 1);
});
