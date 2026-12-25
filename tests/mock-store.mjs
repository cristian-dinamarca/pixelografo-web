import http from "node:http";
const money = {
  price: "12990",
  regular_price: "15990",
  sale_price: "12990",
  currency_code: "CLP",
  currency_symbol: "$",
  currency_minor_unit: 0,
};
const products = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  name: [
    "Cuaderno Pixel",
    "Bolso creativo",
    "Lámina geométrica",
    "Taza estudio",
  ][i % 4],
  slug: `producto-${i + 1}`,
  type: i === 1 ? "variable" : "simple",
  description: "<p>Diseñado para acompañarte todos los días.</p>",
  short_description: "<p>Una selección de Punto Pixel.</p>",
  sku: `PP-${i + 1}`,
  prices: money,
  images: [
    {
      id: i + 1,
      src: "http://localhost:4329/image.svg",
      alt: "Producto de prueba",
    },
  ],
  categories: [{ id: 1, name: "Diseño", slug: "diseno" }],
  attributes:
    i === 1
      ? [
          {
            id: 1,
            name: "Tamaño",
            taxonomy: "pa_tamano",
            has_variations: true,
            terms: [
              { name: "Mediano", slug: "mediano" },
              { name: "Grande", slug: "grande" },
            ],
          },
        ]
      : [],
  is_in_stock: true,
  is_purchasable: true,
  review_count: 1,
  average_rating: "5",
  add_to_cart: { minimum: 1, maximum: 10, multiple_of: 1 },
}));
const totals = {
  total_items: "12990",
  total_items_tax: "0",
  total_fees: "0",
  total_fees_tax: "0",
  total_discount: "0",
  total_discount_tax: "0",
  total_shipping: "0",
  total_shipping_tax: "0",
  total_price: "12990",
  total_tax: "0",
  currency_code: "CLP",
  currency_symbol: "$",
  currency_minor_unit: 0,
};
const cart = {
  items: [],
  items_count: 0,
  needs_shipping: true,
  needs_payment: true,
  has_calculated_shipping: true,
  payment_methods: ["bacs"],
  payment_requirements: [],
  shipping_rates: [],
  totals,
  coupons: [],
  coupons_enabled: true,
};
const user = {
  id: 1,
  email: "test@example.test",
  first_name: "Prueba",
  last_name: "Local",
  billing: { country: "CL", state: "CL-RM", city: "Santiago" },
  shipping: { country: "CL", state: "CL-RM", city: "Santiago" },
};
const order = {
  id: 123,
  number: "123",
  status: "pending",
  currency: "CLP",
  total: "12990",
  payment_method: "bacs",
  can_pay: true,
  items: [{ name: "Cuaderno Pixel", quantity: 1, total: "12990" }],
  billing: user.billing,
  shipping: user.shipping,
};
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost:4329");
  const p = url.pathname;
  let body = "";
  for await (const chunk of req) body += chunk;
  let data;
  try {
    data = JSON.parse(body || "{}");
  } catch {
    data = {};
  }
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cart-Token", "local-test-cart");
  res.setHeader("Nonce", "local-test-nonce");
  res.setHeader("X-WP-Total", "8");
  const send = (value, status = 200) => {
    res.statusCode = status;
    res.end(JSON.stringify(value));
  };
  if (p === "/image.svg") {
    res.setHeader("Content-Type", "image/svg+xml");
    res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#e8e4de"/><rect x="110" y="65" width="180" height="270" rx="10" fill="#718777"/><path d="M130 65v270" stroke="#344d3d" stroke-width="4"/></svg>',
    );
    return;
  }
  if (p.endsWith("/auth/code/request"))
    return send({
      success: true,
      exists: data.email === "test@example.test",
      message: "Código local",
    });
  if (p.endsWith("/auth/code/verify")) {
    if (data.code !== "123456")
      return send({ message: "Código inválido." }, 401);
    return send({ user, session_token: "local-test-session" });
  }
  if (p.endsWith("/auth/me")) return send(user);
  if (p.endsWith("/auth/orders")) return send({ orders: [order] });
  if (p.includes("/orders/")) return send(order);
  if (p.endsWith("/store/settings"))
    return send({
      coupons_enabled: true,
      fiscal_document_mode: "boleta_factura",
    });
  if (p.endsWith("/reviews") || p.includes("/reviews/product/"))
    return send(
      req.method === "POST"
        ? { ok: true, pending: true }
        : {
            reviews: [
              {
                id: 1,
                author: "Cliente de prueba",
                rating: 5,
                content: "<p>Muy buena calidad.</p>",
                verified: true,
                date: "2026-09-25",
                date_label: "25 septiembre",
              },
            ],
          },
    );
  if (p.includes("/products/categories"))
    return send([{ id: 1, name: "Diseño", slug: "diseno" }]);
  if (p.endsWith("/products")) {
    if (url.searchParams.get("type") === "variation")
      return send([
        {
          ...products[1],
          id: 20,
          type: "variation",
          attributes: [
            {
              name: "Tamaño",
              taxonomy: "pa_tamano",
              value: "Mediano",
              terms: [{ name: "Mediano", slug: "mediano" }],
            },
          ],
        },
        {
          ...products[1],
          id: 21,
          type: "variation",
          attributes: [
            {
              name: "Tamaño",
              taxonomy: "pa_tamano",
              value: "Grande",
              terms: [{ name: "Grande", slug: "grande" }],
            },
          ],
        },
      ]);
    return send(
      products.filter(
        (x) =>
          (!url.searchParams.has("slug") ||
            x.slug === url.searchParams.get("slug")) &&
          (!url.searchParams.has("search") ||
            x.name
              .toLowerCase()
              .includes(url.searchParams.get("search").toLowerCase())),
      ),
    );
  }
  if (/\/products\/\d+$/.test(p))
    return send(
      products.find((x) => x.id === Number(p.split("/").at(-1))) || products[1],
    );
  if (p.includes("/cart")) {
    if (p.endsWith("/add-item")) {
      const product =
        products.find((x) => x.id === Number(data.id)) || products[1];
      const old = cart.items.find((x) => x.id === product.id);
      if (old) old.quantity += Number(data.quantity || 1);
      else
        cart.items.push({
          ...product,
          key: `item-${product.id}`,
          quantity: Number(data.quantity || 1),
          quantity_limits: {
            minimum: 1,
            maximum: 10,
            editable: true,
            multiple_of: 1,
          },
        });
    }
    if (p.endsWith("/update-item")) {
      const item = cart.items.find((x) => x.key === data.key);
      if (item) item.quantity = Number(data.quantity);
    }
    if (p.endsWith("/remove-item"))
      cart.items = cart.items.filter((x) => x.key !== data.key);
    if (p.endsWith("/apply-coupon")) {
      cart.coupons = [{ code: data.code }];
      cart.totals.total_discount = "1000";
    }
    if (p.endsWith("/remove-coupon")) {
      cart.coupons = [];
      cart.totals.total_discount = "0";
    }
    cart.items_count = cart.items.reduce((n, x) => n + x.quantity, 0);
    cart.totals.total_items = String(cart.items_count * 12990);
    cart.totals.total_price = cart.totals.total_items;
    return send(cart);
  }
  if (p.endsWith("/checkout"))
    return send({
      billing_address: user.billing,
      shipping_address: user.shipping,
      payment_methods: ["bacs"],
      payment_requirements: [],
      totals,
      shipping_rates: [],
      __experimentalCart: cart,
      order_id: 123,
      status: "checkout-draft",
    });
  if (p.includes("checkout-session"))
    return send({ token: "local-checkout", ok: true });
  send({ ok: true, ...user });
});
server.listen(4329, "127.0.0.1", () =>
  console.log("Mock WooCommerce: http://localhost:4329 (solo datos de prueba)"),
);
