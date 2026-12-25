import assert from "node:assert/strict";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";
function load(path, globals = {}) {
  const exports = {};
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  vm.runInNewContext(outputText, {
    exports,
    Request,
    URL,
    Date,
    Set,
    ...globals,
  });
  return exports;
}
const security = load("src/lib/privacy-security.ts");
const make = (method, headers = {}) =>
  new Request("https://pixelografo.cl/api/cart", { method, headers });
assert.equal(
  security.isCrossSiteMutation(
    make("POST", { origin: "https://evil.example" }),
  ),
  true,
);
assert.equal(
  security.isCrossSiteMutation(make("POST", { origin: "null" })),
  true,
);
assert.equal(
  security.isCrossSiteMutation(
    make("POST", { origin: "https://pixelografo.cl" }),
  ),
  false,
);
assert.equal(
  security.isCrossSiteMutation(
    make("POST", { "sec-fetch-site": "cross-site" }),
  ),
  true,
);
assert.equal(
  security.isCrossSiteMutation(make("GET", { origin: "https://evil.example" })),
  false,
);
assert.equal(security.isCrossSiteMutation(make("POST")), false);
const local = new Map([
  ["unrelated", "keep"],
  ["astro_checkout_saved_v1", "address"],
  ["astro_checkout_session_token_v1", "old-token"],
]);
const session = new Map([["astro_checkout_draft_v2", "draft"]]);
const storage = load("src/lib/checkout-storage.ts", {
  window: {
    localStorage: { removeItem: (key) => local.delete(key) },
    sessionStorage: { removeItem: (key) => session.delete(key) },
  },
});
const now = Date.now();
assert.equal(
  storage.isFreshCheckoutDraft({ created_at: now - 1000 }, now),
  true,
);
assert.equal(
  storage.isFreshCheckoutDraft(
    { created_at: now - storage.DRAFT_MAX_AGE },
    now,
  ),
  false,
);
assert.equal(storage.isFreshCheckoutDraft({ created_at: now + 1 }, now), false);
assert.equal(
  storage.isFreshCheckoutDraft({ created_at: "invalid" }, now),
  false,
);
assert.equal(storage.isFreshCheckoutDraft({}, now), false);
assert.equal(
  storage.isFreshSavedAddress(
    { created_at: now - 1000, expires: now + 1000 },
    now,
  ),
  true,
);
assert.equal(storage.isFreshSavedAddress({ expires: now + 1000 }, now), false);
assert.equal(
  storage.isFreshSavedAddress(
    { created_at: now, expires: now + 365 * 86400000 },
    now,
  ),
  false,
);
assert.equal(
  storage.isFreshSavedAddress(
    { created_at: now - storage.SAVED_ADDRESS_MAX_AGE, expires: now },
    now,
  ),
  false,
);
assert.equal(storage.clearCheckoutStorage(), true);
assert.equal(local.size, 1);
assert.equal(local.get("unrelated"), "keep");
assert.equal(session.size, 0);
const blocked = load("src/lib/checkout-storage.ts", {
  window: {
    get localStorage() {
      throw new Error("blocked");
    },
    sessionStorage: { removeItem() {} },
  },
});
assert.equal(blocked.clearCheckoutStorage(), false);
const checkout = readFileSync(
  "src/components/section/StoreCheckout.astro",
  "utf8",
);
assert.match(checkout, /checked=\{false\}/);
assert.doesNotMatch(checkout, /localStorage\.setItem\(CHECKOUT_SESSION_KEY/);
console.log(
  "OK: cross-site requests, draft expiry, local data removal, optional storage.",
);
