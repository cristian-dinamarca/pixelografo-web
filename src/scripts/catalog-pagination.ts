/** Keep pagination local to the catalog; normal links remain the no-JS fallback. */
export function initCatalogPagination() {
  const results = document.querySelector<HTMLElement>("#catalog-results");
  const feedback = document.querySelector<HTMLElement>(
    ".store-catalog_feedback",
  );
  const message = feedback?.querySelector<HTMLElement>(
    "[data-catalog-message]",
  );
  const retry = feedback?.querySelector<HTMLButtonElement>(
    "[data-catalog-retry]",
  );
  if (!results || !feedback || !message || !retry) return;

  history.scrollRestoration = "manual";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let displayedURL = new URL(location.href);
  let request: AbortController | undefined;
  let failedURL: URL | undefined;
  let releaseHeight = 0;

  const isPagination = (url: URL) => {
    const filters = (value: URL) => {
      const params = new URLSearchParams(value.search);
      params.delete("page");
      params.sort();
      return params.toString();
    };
    return (
      url.origin === displayedURL.origin &&
      url.pathname === displayedURL.pathname &&
      filters(url) === filters(displayedURL)
    );
  };

  const scrollToResults = () => {
    // Only fixed/sticky headers need an offset; the normal header scrolls away.
    const header = document.querySelector<HTMLElement>(".shop-header");
    const pinned =
      header && ["fixed", "sticky"].includes(getComputedStyle(header).position);
    const top = Math.max(
      0,
      results.getBoundingClientRect().top +
        window.scrollY -
        (pinned ? header.getBoundingClientRect().height : 0) -
        24,
    );
    const lenis = (
      window as Window & {
        __siteLenis?: {
          resize(): void;
          scrollTo(
            top: number,
            options: { duration: number; immediate: boolean },
          ): void;
        };
      }
    ).__siteLenis;
    if (lenis) {
      lenis.resize();
      lenis.scrollTo(top, { duration: 0.6, immediate: reduced.matches });
    } else {
      window.scrollTo({
        top,
        behavior: reduced.matches ? "instant" : "smooth",
      });
    }
  };

  const load = async (url: URL, traversal = false, keyboard = false) => {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    clearTimeout(releaseHeight);
    results.style.minHeight = `${results.getBoundingClientRect().height}px`;
    results.setAttribute("aria-busy", "true");
    feedback.hidden = true;
    retry.hidden = true;
    failedURL = undefined;
    const loadingNotice = window.setTimeout(() => {
      feedback.dataset.state = "loading";
      message.textContent = "Cargando productos…";
      feedback.hidden = false;
    }, 150);
    const deadline = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        credentials: "same-origin",
      });
      // A session that expired should still reach the access form normally.
      const destination = new URL(response.url);
      if (response.redirected && !isPagination(destination)) {
        location.assign(response.url);
        return;
      }
      if (!response.ok) throw new Error("Catalog unavailable");
      const page = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      const next = page.querySelector<HTMLElement>(
        '#catalog-results[data-catalog-valid="true"]',
      );
      if (!next) throw new Error("Missing catalog");
      // Prepare the first row before insertion; lazy images otherwise wait until
      // after scrolling and leave a second, visible loading phase.
      const images = [
        ...next.querySelectorAll<HTMLImageElement>(
          ".card_visual > img:first-child",
        ),
      ].slice(0, 5);
      await Promise.race([
        Promise.all(
          images.map(async (image) => {
            image.loading = "eager";
            const preload = new Image();
            preload.src = image.src;
            await preload.decode().catch(() => {});
          }),
        ),
        new Promise<void>((resolve) => window.setTimeout(resolve, 3000)),
      ]);
      if (controller.signal.aborted)
        throw new Error("Catalog request interrupted");
      // Opt out of the global stagger when inserting an already prepared grid.
      results.setAttribute("data-scroll-reveal", "false");
      results.replaceChildren(...next.childNodes);
      results.dataset.catalogPage = next.dataset.catalogPage;
      const count = document.querySelector(".store-catalog_count");
      const nextCount = page.querySelector(".store-catalog_count");
      if (count && nextCount) count.textContent = nextCount.textContent;
      document.title = page.title;
      const canonical = document.querySelector<HTMLLinkElement>(
        'link[rel="canonical"]',
      );
      const nextCanonical = page.querySelector<HTMLLinkElement>(
        'link[rel="canonical"]',
      );
      if (canonical && nextCanonical) canonical.href = nextCanonical.href;
      const arrived = new URL(response.url);
      arrived.hash = "catalog-results";
      if (!traversal) history.pushState(history.state, "", arrived);
      displayedURL = arrived;
      if (keyboard || results.contains(document.activeElement))
        results.focus({ preventScroll: true });
      scrollToResults();
      if (!reduced.matches) {
        results
          .querySelector(".product-grid_wrap")
          ?.animate([{ opacity: 0.85 }, { opacity: 1 }], {
            duration: 180,
            easing: "ease-out",
          });
      }
      releaseHeight = window.setTimeout(
        () => {
          results.style.minHeight = "";
          lenisResize();
        },
        reduced.matches ? 0 : 700,
      );
      feedback.dataset.state = "success";
      message.textContent = `Página ${next.dataset.catalogPage}. ${nextCount?.textContent?.trim() || "Productos actualizados."}`;
      feedback.hidden = false;
    } catch {
      if (request !== controller) return;
      // On a failed history traversal the URL must still match the visible cards.
      if (traversal) history.replaceState(history.state, "", displayedURL);
      failedURL = url;
      feedback.dataset.state = "error";
      message.textContent =
        "No pudimos cargar esa página. Tus productos siguen visibles.";
      retry.hidden = false;
      feedback.hidden = false;
      results.style.minHeight = "";
    } finally {
      clearTimeout(loadingNotice);
      clearTimeout(deadline);
      if (request === controller) {
        results.removeAttribute("aria-busy");
        request = undefined;
      }
    }
  };

  const lenisResize = () => {
    (
      window as Window & { __siteLenis?: { resize(): void } }
    ).__siteLenis?.resize();
  };

  results.addEventListener("click", (event) => {
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>(
            ".store-catalog_pagination a[href]",
          )
        : null;
    if (
      !link ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      link.download ||
      (link.target && link.target !== "_self")
    )
      return;
    const url = new URL(link.href);
    if (!isPagination(url)) return;
    event.preventDefault();
    if (request || link.getAttribute("aria-current") === "page") return;
    void load(url, false, event.detail === 0);
  });
  retry.addEventListener("click", () => {
    if (failedURL && !request) void load(failedURL, false, true);
  });
  window.addEventListener("popstate", () => {
    const url = new URL(location.href);
    if (
      url.pathname === displayedURL.pathname &&
      url.search === displayedURL.search
    ) {
      // Returning to the still-visible page cancels an unfinished traversal.
      const pending = request;
      request = undefined;
      pending?.abort();
      feedback.hidden = true;
      results.removeAttribute("aria-busy");
      results.style.minHeight = "";
      return;
    }
    if (isPagination(url)) void load(url, true, true);
    else location.reload();
  });
  window.addEventListener("pagehide", () => {
    request?.abort();
    clearTimeout(releaseHeight);
    history.scrollRestoration = "auto";
  });
  window.addEventListener("pageshow", () => {
    history.scrollRestoration = "manual";
  });
}
