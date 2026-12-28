import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(
  readFileSync(
    new URL("../src/scripts/catalog-pagination.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const tick = () => new Promise((resolve) => setImmediate(resolve));

function fixture({ reduced = false, lenis = true } = {}) {
  class Element {
    constructor() {
      this.style = {};
      this.dataset = {};
      this.attributes = new Map();
      this.events = {};
      this.hidden = true;
      this.textContent = "";
      this.childNodes = ["original cards"];
      this.grid = { animate: () => animations++ };
    }
    addEventListener(name, callback) {
      this.events[name] = callback;
    }
    setAttribute(name, value) {
      this.attributes.set(name, value);
    }
    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    }
    removeAttribute(name) {
      this.attributes.delete(name);
    }
    getBoundingClientRect() {
      return { top: -500, height: 1200 };
    }
    contains() {
      return false;
    }
    focus(options) {
      this.focusOptions = options;
    }
    replaceChildren(...children) {
      this.childNodes = children;
    }
    querySelector() {
      return this.grid;
    }
    querySelectorAll() {
      return [];
    }
    closest() {
      return this;
    }
  }
  const results = new Element(),
    feedback = new Element(),
    message = new Element(),
    retry = new Element();
  feedback.querySelector = (selector) =>
    selector.includes("message") ? message : retry;
  const count = new Element();
  let animations = 0,
    resizeCalls = 0;
  const scrolls = [],
    calls = [],
    timers = new Map(),
    events = {};
  let timerId = 0;
  const location = new URL("https://pixelografo.cl/tienda?sort=newest");
  location.assign = (url) => {
    location.assigned = url;
  };
  location.reload = () => {
    location.reloaded = true;
  };
  const history = {
    state: { existing: true },
    entries: [],
    pushState(state, _, url) {
      this.entries.push(String(url));
      location.href = url;
    },
    replaceState(state, _, url) {
      location.href = url;
    },
  };
  const document = {
    title: "Tienda",
    activeElement: null,
    querySelector(selector) {
      return (
        {
          "#catalog-results": results,
          ".store-catalog_feedback": feedback,
          ".store-catalog_count": count,
        }[selector] ?? null
      );
    },
  };
  const window = {
    scrollY: 1000,
    matchMedia: () => ({ matches: reduced }),
    addEventListener(name, callback) {
      events[name] = callback;
    },
    scrollTo(options) {
      scrolls.push(options);
    },
    setTimeout(callback, delay) {
      timers.set(++timerId, { callback, delay });
      return timerId;
    },
    __siteLenis: lenis
      ? {
          resize() {
            resizeCalls++;
          },
          scrollTo(top, options) {
            scrolls.push({ top, ...options });
          },
        }
      : undefined,
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    document,
    window,
    location,
    history,
    Element,
    URL,
    URLSearchParams,
    AbortController,
    getComputedStyle: () => ({ position: "relative" }),
    clearTimeout: (id) => timers.delete(id),
    fetch(url, options) {
      return new Promise((resolve, reject) => {
        calls.push({
          url: String(url),
          resolve,
          reject,
          signal: options.signal,
        });
        options.signal.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      });
    },
    DOMParser: class {
      parseFromString(number) {
        const next = new Element();
        next.dataset.catalogPage = number;
        next.childNodes = [`cards page ${number}`];
        const nextCount = { textContent: `Mostrando página ${number}` };
        return {
          title: "Tienda",
          querySelector: (selector) =>
            selector.startsWith("#catalog-results")
              ? next
              : selector === ".store-catalog_count"
                ? nextCount
                : null,
        };
      }
    },
  });
  exports.initCatalogPagination();
  const click = (page, overrides = {}) => {
    const link = new Element();
    link.href = `https://pixelografo.cl/tienda?sort=newest&page=${page}#catalog-results`;
    const event = {
      target: link,
      button: 0,
      detail: 1,
      preventDefault() {
        this.prevented = true;
      },
      ...overrides,
    };
    results.events.click(event);
    return event;
  };
  const respond = (index, page, ok = true) =>
    calls[index].resolve({
      ok,
      url: calls[index].url,
      text: async () => String(page),
    });
  return {
    results,
    feedback,
    message,
    retry,
    history,
    location,
    events,
    scrolls,
    calls,
    timers,
    click,
    respond,
    count,
    get animations() {
      return animations;
    },
    get resizeCalls() {
      return resizeCalls;
    },
  };
}

test("keeps existing cards until ready, blocks repeated clicks and scrolls once after swapping", async () => {
  const f = fixture();
  f.click(2);
  f.click(2);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.results.childNodes, ["original cards"]);
  assert.equal(f.scrolls.length, 0);
  assert.equal(f.results.getAttribute("aria-busy"), "true");
  assert.equal(f.feedback.hidden, true);
  [...f.timers.values()].find((timer) => timer.delay === 150).callback();
  assert.match(f.message.textContent, /Cargando/);
  f.respond(0, 2);
  await tick();
  assert.deepEqual(f.results.childNodes, ["cards page 2"]);
  assert.equal(f.results.getAttribute("data-scroll-reveal"), "false");
  assert.equal(f.results.getAttribute("aria-busy"), null);
  assert.equal(f.history.entries.length, 1);
  assert.equal(f.scrolls.length, 1);
  assert.equal(f.scrolls[0].top, 476);
  assert.equal(f.animations, 1);
  assert.match(f.count.textContent, /página 2/);
});

test("failed requests preserve products and URL, and retry succeeds without a reload", async () => {
  const f = fixture();
  f.click(2);
  f.respond(0, 2, false);
  await tick();
  assert.deepEqual(f.results.childNodes, ["original cards"]);
  assert.equal(f.history.entries.length, 0);
  assert.equal(f.scrolls.length, 0);
  assert.equal(f.feedback.dataset.state, "error");
  assert.equal(f.retry.hidden, false);
  f.retry.events.click();
  f.respond(1, 2);
  await tick();
  assert.deepEqual(f.results.childNodes, ["cards page 2"]);
  assert.equal(f.results.focusOptions.preventScroll, true);
});

test("back/forward restore the catalog without adding history entries; reduced motion skips animations", async () => {
  const f = fixture({ reduced: true, lenis: false });
  f.click(2, { detail: 0 });
  f.respond(0, 2);
  await tick();
  f.location.href = "https://pixelografo.cl/tienda?sort=newest";
  f.events.popstate();
  f.respond(1, 1);
  await tick();
  assert.deepEqual(f.results.childNodes, ["cards page 1"]);
  assert.equal(f.history.entries.length, 1);
  assert.equal(f.animations, 0);
  assert.equal(f.scrolls[0].behavior, "instant");
  assert.equal(f.results.focusOptions.preventScroll, true);
  f.location.href = "https://pixelografo.cl/tienda?sort=newest&page=2";
  f.events.popstate();
  f.respond(2, 2);
  await tick();
  assert.deepEqual(f.results.childNodes, ["cards page 2"]);
  assert.equal(f.history.entries.length, 1);
});

test("modified clicks keep native link behavior and superseded history requests cannot replace newer cards", async () => {
  const f = fixture();
  assert.equal(f.click(2, { ctrlKey: true }).prevented, undefined);
  assert.equal(f.calls.length, 0);
  f.click(2);
  f.location.href = "https://pixelografo.cl/tienda?sort=newest&page=3";
  f.events.popstate();
  assert.equal(f.calls[0].signal.aborted, true);
  f.respond(1, 3);
  await tick();
  assert.deepEqual(f.results.childNodes, ["cards page 3"]);
  assert.equal(f.feedback.dataset.state, "success");
});

test("returning to the visible page cancels an unfinished back navigation", async () => {
  const f = fixture();
  f.click(2);
  f.respond(0, 2);
  await tick();
  const visibleURL = f.location.href;
  f.location.href = "https://pixelografo.cl/tienda?sort=newest";
  f.events.popstate();
  f.location.href = visibleURL;
  f.events.popstate();
  await tick();
  assert.equal(f.calls[1].signal.aborted, true);
  assert.deepEqual(f.results.childNodes, ["cards page 2"]);
  assert.equal(f.results.getAttribute("aria-busy"), null);
  assert.equal(f.feedback.hidden, true);
});
