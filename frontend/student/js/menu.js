/* Client-side script for TrayUP student (menu). */
(function () {
  const categories = ["All", "Breakfast", "Lunch", "Snacks", "Drinks", "Sandwiches", "Culinary Range", "Frankie", "Hot Favourites", "Cold Refreshers", "Omelette & Quick Eats", "Burger", "Finer Juice and Chats", "Rolls", "Grill Sandwich", "Maggie", "Pasta", "Fun With Fruits", "Fresh Fruit Juice", "Shakes", "Tea & Coffee", "Featured"];

  const header = document.getElementById("app-header");
  const grid = document.getElementById("food-grid");
  const drawer = document.getElementById("cart-drawer");
  const heroTrack = document.getElementById("hero-track");
  const heroCount = document.getElementById("hero-slide-count");
  const heroCarousel = document.querySelector(".menu-hero");
  const compactViewport = window.matchMedia("(max-width: 680px)");
  const mobileCartButton = document.querySelector("[data-mobile-cart]");
  const mobileCartCount = document.querySelector("[data-mobile-cart-count]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const heroTransitionDuration = 700;
  let activeCategory = "Featured";
  let activeMood = "";
  let activeCanteen = "all";
  let heroProducts = [];
  let heroIndex = 0;
  let heroTimer = null;
  let heroTransitionTimer = null;
  let queuedHeroDirections = [];
  let heroPaused = reducedMotion.matches;
  let heroTransitioning = false;
  let heroDirection = 1;
  let catalog = [];
  let catalogLoading = true;
  let catalogError = "";

  const searchParams = new URLSearchParams(window.location.search);
  const requestedCategory = searchParams.get("category");
  if (requestedCategory === "Popular") activeCategory = "Featured";
  else if (categories.includes(requestedCategory)) activeCategory = requestedCategory;
  const requestedCanteen = searchParams.get("canteen");
  if (requestedCanteen) activeCanteen = requestedCanteen;
  const initialSearch = searchParams.get("search");
  if (initialSearch) activeCategory = "All";
  header.innerHTML = trayComponents.header(activeCategory);
  const searchInput = document.querySelector(".search input");
  if (initialSearch && searchInput) searchInput.value = initialSearch;

  function rupees(value) {
    return `₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  }

  function normalizeSearch(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function searchScore(item, rawQuery) {
    const query = normalizeSearch(rawQuery);
    if (!query) return 1;

    const name = normalizeSearch(item.name);
    const category = normalizeSearch(item.category);
    const description = normalizeSearch(item.description);
    const canteenName = normalizeSearch(item.canteenName);
    const searchable = `${name} ${category} ${description} ${canteenName}`;
    const queryWords = query.split(" ").filter(Boolean);

    if (name === query) return 100;
    if (name.startsWith(query)) return 90;
    if (name.includes(query)) return 80;
    if (category === query) return 70;
    if (category.includes(query)) return 60;

    let score = 0;
    queryWords.forEach((word) => {
      if (word.length < 2) return;
      if (name.includes(word)) score += 35;
      else if (category.includes(word)) score += 25;
      else if (description.includes(word)) score += 15;
      else if (searchable.includes(word)) score += 5;
    });

    return score;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function matchesMood(item, mood) {
    const text = `${item.name} ${item.description}`.toLowerCase();
    const matches = {
      spicy: /\b(masala|biryani|chole|pav bhaji|pakoda|momos|chilli|spicy)\b/,
      comfort: /\b(dosa|idli|pongal|paratha|thali|dal|rajma|rice|poori)\b/,
      quick: /\b(samosa|fries|burger|momos|sandwich|pakoda|pizza|puri)\b/,
      sweet: /\b(chocolate|oreo|mango|milkshake|lassi|strawberry|sweet)\b/,
      refreshing: /\b(juice|soda|lime|lassi|buttermilk|water|cold coffee|milkshake)\b/
    };
    return Boolean(matches[mood] && matches[mood].test(text));
  }

  function populateCanteenFilter() {
    const select = document.getElementById("canteen-filter");
    if (!select) return;
    const apiCanteens = window.trayCatalog?.getCanteens ? window.trayCatalog.getCanteens() : [];
    const map = new Map();
    apiCanteens.forEach((entry) => {
      if (entry && entry.id) map.set(String(entry.id), String(entry.name || entry.id));
    });
    catalog.forEach((item) => {
      const cid = String(item.canteenId || "canteen_1");
      if (!map.has(cid)) {
        map.set(cid, item.canteenName || (cid === "canteen_2" ? "TrayUP Canteen 2" : "TrayUP Canteen 1"));
      }
    });
    const entries = Array.from(map.entries());
    select.innerHTML = `<option value="all">All canteens</option>` +
      entries.map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join("");
    select.hidden = entries.length <= 1;
    if (activeCanteen !== "all" && map.has(activeCanteen)) {
      select.value = activeCanteen;
    } else {
      activeCanteen = "all";
      select.value = "all";
    }
  }

  function renderCategoryRail() {
    const rail = document.getElementById("category-rail");
    if (!rail) return;
    const scoped = activeCanteen === "all"
      ? catalog
      : catalog.filter((item) => (item.canteenId || "canteen_1") === activeCanteen);
    const categoryItems = [];
    Array.from(new Set(scoped.map((item) => item.category))).forEach((category) => {
      const item = scoped.find((product) => product.category === category && product.isAvailable)
        || scoped.find((product) => product.category === category);
      if (item) categoryItems.push({ category, item });
    });
    rail.innerHTML = categoryItems.map(({ category, item }, index) => `
      <button class="category-tile" type="button" data-category="${escapeHtml(category)}" aria-label="Browse ${escapeHtml(category)}">
        ${item.image ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy">` : ""}
        <strong>${escapeHtml(category)}</strong>
      </button>
    `).join("");
  }

  function heroSlideMarkup(item) {
    return `
      <a class="hero-slide" href="./student/product.html?id=${encodeURIComponent(item.id)}"
        aria-label="Order ${escapeHtml(item.name)} for ${rupees(item.price)}. ${escapeHtml(item.description)}"
        aria-hidden="true" tabindex="-1" inert>
        <img class="hero-slide-image" src="${escapeHtml(item.image)}" alt="" loading="eager">
        <div class="hero-copy">
          <span class="hero-category">${escapeHtml(item.category)}</span>
          <h1>${escapeHtml(item.name)}</h1>
          <p>${escapeHtml(item.description)}</p>
          <div class="hero-slide-footer">
            <span class="hero-slide-price">${rupees(item.price)}</span>
            <span class="hero-slide-cta">View dish</span>
          </div>
        </div>
      </a>
    `;
  }

  function renderHero() {
    if (catalogLoading || catalogError || !catalog.length) {
      heroCarousel.hidden = true;
      window.clearInterval(heroTimer);
      return;
    }
    const scoped = activeCanteen === "all"
      ? catalog
      : catalog.filter((item) => (item.canteenId || "canteen_1") === activeCanteen);
    heroProducts = scoped.filter((item) => item.isFeatured && item.isAvailable);

    if (!heroProducts.length) {
      heroCarousel.hidden = true;
      window.clearInterval(heroTimer);
      return;
    }

    heroCarousel.hidden = false;
    heroIndex = 0;
    heroTrack.innerHTML = heroSlideMarkup(heroProducts[heroIndex]);
    heroTrack.style.transition = "none";
    heroTrack.style.transform = "translateX(0)";
    setAccessibleHeroSlide(0);
    heroCount.textContent = `01 / ${String(heroProducts.length).padStart(2, "0")}`;
    heroTrack.getBoundingClientRect();
    heroTrack.style.transition = "";
    updateHeroAutoplay();
  }

  function setAccessibleHeroSlide(activeIndex) {
    Array.from(heroTrack.children).forEach((slide, index) => {
      const active = index === activeIndex;
      slide.setAttribute("aria-hidden", String(!active));
      slide.tabIndex = active ? 0 : -1;
      if (active) slide.removeAttribute("inert");
      else slide.setAttribute("inert", "");
    });
  }

  function finishHeroTransition() {
    if (!heroTransitioning) return;
    window.clearTimeout(heroTransitionTimer);
    heroTransitionTimer = null;
    if (heroDirection > 0) heroTrack.firstElementChild?.remove();
    else heroTrack.lastElementChild?.remove();
    heroTrack.style.transition = "none";
    heroTrack.style.transform = "translateX(0)";
    setAccessibleHeroSlide(0);
    heroTransitioning = false;
    heroTrack.getBoundingClientRect();
    heroTrack.style.transition = "";

    const queuedDirection = queuedHeroDirections.shift();
    if (queuedDirection) showHeroSlide(queuedDirection, true);
  }

  function showHeroSlide(direction, queueIfTransitioning = false) {
    if (heroProducts.length < 2) return;
    if (heroTransitioning) {
      if (queueIfTransitioning && queuedHeroDirections.length < 8) {
        queuedHeroDirections.push(direction);
      }
      return;
    }

    heroDirection = direction;
    heroIndex = (heroIndex + direction + heroProducts.length) % heroProducts.length;
    const nextSlide = heroSlideMarkup(heroProducts[heroIndex]);
    if (direction > 0) {
      heroTrack.insertAdjacentHTML("beforeend", nextSlide);
      heroTrack.style.transform = "translateX(0)";
      heroTrack.getBoundingClientRect();
      heroTrack.style.transform = "translateX(-100%)";
      setAccessibleHeroSlide(1);
    } else {
      heroTrack.insertAdjacentHTML("afterbegin", nextSlide);
      heroTrack.style.transition = "none";
      heroTrack.style.transform = "translateX(-100%)";
      heroTrack.getBoundingClientRect();
      setAccessibleHeroSlide(0);
      heroTrack.style.transition = "";
      heroTrack.style.transform = "translateX(0)";
    }
    heroTransitioning = true;
    heroCount.textContent = `${String(heroIndex + 1).padStart(2, "0")} / ${String(heroProducts.length).padStart(2, "0")}`;
    heroTransitionTimer = window.setTimeout(finishHeroTransition, heroTransitionDuration + 300);
    if (reducedMotion.matches) finishHeroTransition();
  }

  ["transitionend", "transitioncancel"].forEach((eventName) => {
    heroTrack.addEventListener(eventName, (event) => {
      if (event.target === heroTrack && event.propertyName === "transform") finishHeroTransition();
    });
  });

  function updateHeroAutoplay() {
    window.clearInterval(heroTimer);
    if (heroPaused || compactViewport.matches || heroProducts.length < 2 || document.hidden) return;
    heroTimer = window.setInterval(() => showHeroSlide(1), 5200);
  }

  document.getElementById("hero-previous").addEventListener("click", () => showHeroSlide(-1, true));
  document.getElementById("hero-next").addEventListener("click", () => showHeroSlide(1, true));
  heroCarousel.addEventListener("mouseenter", () => window.clearInterval(heroTimer));
  heroCarousel.addEventListener("mouseleave", updateHeroAutoplay);
  heroCarousel.addEventListener("focusin", () => window.clearInterval(heroTimer));
  heroCarousel.addEventListener("focusout", (event) => {
    if (!heroCarousel.contains(event.relatedTarget)) updateHeroAutoplay();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && heroTransitioning) finishHeroTransition();
    updateHeroAutoplay();
  });
  reducedMotion.addEventListener?.("change", (event) => {
    heroPaused = event.matches;
    if (heroPaused && heroTransitioning) finishHeroTransition();
    updateHeroAutoplay();
  });
  compactViewport.addEventListener?.("change", updateHeroAutoplay);

  function renderCatalog() {
    const menuHeading = document.querySelector(".menu-heading h2");
    if (catalogLoading) {
      if (menuHeading) menuHeading.textContent = "Loading menu…";
      grid.innerHTML = `<div class="empty-state" role="status" style="grid-column:1/-1"><h3>Loading live canteen menu…</h3><p>Fetching today's dishes and availability.</p></div>`;
      return;
    }

    if (catalogError) {
      if (menuHeading) menuHeading.textContent = "Menu unavailable";
      grid.innerHTML = `
        <div class="empty-state" role="alert" style="grid-column:1/-1">
          <h3>Could not load the live menu</h3>
          <p>${escapeHtml(catalogError)}</p>
          <button class="btn btn-primary" type="button" data-retry-menu>Try again</button>
        </div>`;
      return;
    }

    if (!catalog.length) {
      if (menuHeading) menuHeading.textContent = "Menu";
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1">
          <h3>No dishes on the menu yet</h3>
          <p>The canteen team hasn't published dishes right now. Please check back soon.</p>
        </div>`;
      return;
    }

    const query = document.querySelector(".search input")?.value.trim() || "";
    const normalizedQuery = normalizeSearch(query);
    const availability = document.getElementById("availability-filter")?.value || "all";
    const diet = document.getElementById("diet-filter")?.value || "all";
    const isFeaturedView = activeCategory === "Featured";
    const multiCanteen = new Set(catalog.map((item) => item.canteenId || "canteen_1")).size > 1;

    const visible = catalog
      .map((item) => ({ item, score: searchScore(item, query) }))
      .filter(({ item, score }) =>
        score > 0 &&
        (activeCanteen === "all" || (item.canteenId || "canteen_1") === activeCanteen) &&
        (!activeMood || matchesMood(item, activeMood)) &&
        (normalizedQuery ||
          activeCategory === "All" ||
          (isFeaturedView ? item.isFeatured : item.category === activeCategory)) &&
        (availability !== "available" || item.isAvailable) &&
        (diet === "all" ||
          (diet === "veg" && item.isVeg) ||
          (diet === "nonveg" && !item.isVeg && item.dietType !== "egg") ||
          (diet === "egg" && (item.dietType === "egg" ||
            /\begg\b/i.test(`${item.name} ${item.description}`))))
      )
      .sort((a, b) => b.score - a.score)
      .map(({ item }) => item);

    if (!visible.length) {
      grid.innerHTML = "";
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.gridColumn = "1/-1";
      const title = document.createElement("h3");
      title.textContent = normalizedQuery ? "Couldn't find that craving" :
        isFeaturedView ? "No featured dishes right now" : "No dishes found";
      const copy = document.createElement("p");
      copy.textContent = normalizedQuery ? `No menu items matched "${query}". Try another dish or category.` :
        isFeaturedView ? "Browse the full menu to find something you love." : "Try a different category, canteen, or search.";
      empty.append(title, copy);
      grid.appendChild(empty);
      if (menuHeading) {
        menuHeading.textContent = normalizedQuery ? "Search results" : isFeaturedView ? "Featured dishes" : activeCategory;
      }
      return;
    }

    if (menuHeading) {
      menuHeading.textContent = normalizedQuery ? `Results for "${query}"` :
        activeCategory === "Featured" ? "Featured dishes" :
        activeCategory === "All" ? "All dishes" : activeCategory;
    }

    grid.innerHTML = visible.map((item) => {
      const eyebrow = multiCanteen && item.canteenName
        ? `${escapeHtml(item.category)} · ${escapeHtml(item.canteenName)}`
        : escapeHtml(item.category);
      return `
      <article class="food-card" data-id="${escapeHtml(item.id)}">
        <div class="food-card-image-wrap${item.image ? "" : " food-image-unavailable"}">
          <a class="food-card-image-link" href="./student/product.html?id=${encodeURIComponent(item.id)}" aria-label="View ${escapeHtml(item.name)} details">
            ${item.image ? `<img class="food-card-image" src="${escapeHtml(item.image)}" alt="" loading="lazy" decoding="async">` : ""}
          </a>
          ${item.isFeatured ? '<span class="food-card-ribbon">Featured</span>' : ""}
        </div>
        <div class="food-card-body">
          <span class="eyebrow">${eyebrow}</span>
          <h3><a href="./student/product.html?id=${encodeURIComponent(item.id)}">${escapeHtml(item.name)}</a></h3>
          <p class="food-card-description">${escapeHtml(item.description || "")}</p>
          <div class="food-card-status-row">
            <span class="status ${item.isAvailable ? "" : "danger"}">${item.isAvailable ? "On menu" : "Sold out"}</span>
            <span class="food-card-diet ${item.dietType === "egg" || /\begg\b/i.test(`${item.name} ${item.description}`) ? "is-egg" : item.isVeg ? "is-veg" : "is-non-veg"}">${item.dietType === "egg" || /\begg\b/i.test(`${item.name} ${item.description}`) ? "Egg" : item.isVeg ? "Veg" : "Non-veg"}</span>
          </div>
          <div class="food-meta">
            <span class="price">${rupees(item.price)}</span>
            <div class="food-card-actions" data-card-actions="${escapeHtml(item.id)}">
              <button class="food-card-add" type="button" data-card-add="${escapeHtml(item.id)}" aria-label="Add ${escapeHtml(item.name)} to your tray" ${item.isAvailable ? "" : "disabled"}>Add</button>
              <div class="food-card-quantity" data-card-quantity-control="${escapeHtml(item.id)}" hidden>
                <button type="button" data-card-qty="-1" data-id="${escapeHtml(item.id)}" aria-label="Remove one ${escapeHtml(item.name)}">−</button>
                <span data-card-quantity>0</span>
                <button type="button" data-card-qty="1" data-id="${escapeHtml(item.id)}" aria-label="Add one ${escapeHtml(item.name)}">+</button>
              </div>
            </div>
          </div>
        </div>
      </article>`;
    }).join("");
    updateCardQuantities();
  }

  function getCart() {
    return typeof trayStorage.getCart === "function"
      ? trayStorage.getCart()
      : trayStorage.get("trayup-cart", []);
  }

  function saveCart(cart) {
    const saved = trayStorage.set("trayup-cart", cart);
    renderCart();
    if (!saved && window.trayNotify) {
      window.trayNotify("Could not save your tray in browser storage.");
    }
    return saved;
  }

  function renderCart() {
    const cart = getCart();
    const quantity = cart.reduce((sum, item) => sum + Number(item.qty || 0), 0);
    document.getElementById("cart-count").textContent = quantity;
    mobileCartCount.textContent = quantity;
    mobileCartCount.hidden = quantity === 0;
    mobileCartButton.setAttribute("aria-label", `Open cart, ${quantity} ${quantity === 1 ? "item" : "items"}`);
    document.getElementById("cart-total").textContent = rupees(cart.reduce((sum, item) => sum + item.price * item.qty, 0));
    document.getElementById("cart-items").innerHTML = cart.length ? cart.map((item) => `
      <div class="cart-item">
        ${item.image ? `<img src="${escapeHtml(item.image)}" alt="">` : ""}
        <div><strong>${escapeHtml(item.name)}</strong><span>${rupees(item.price)}${item.canteenName ? ` · ${escapeHtml(item.canteenName)}` : ""}</span>
          <div class="qty-control">
            <button type="button" data-qty="-1" data-id="${escapeHtml(item.id)}" aria-label="Remove one ${escapeHtml(item.name)}">−</button>
            <span>${Number(item.qty) || 0}</span>
            <button type="button" data-qty="1" data-id="${escapeHtml(item.id)}" aria-label="Add one ${escapeHtml(item.name)}">+</button>
          </div>
        </div>
      </div>
    `).join("") : `<div class="empty-state"><p>Your cart is empty</p><a href="#popular">Browse the menu</a></div>`;
    document.getElementById("drawer-checkout").hidden = !cart.length;
    updateCardQuantities();
    const count = document.getElementById("cart-count");
    count.classList.remove("cart-count-pop");
    requestAnimationFrame(() => count.classList.add("cart-count-pop"));
  }

  function updateCardQuantities() {
    const cart = getCart();
    document.querySelectorAll("[data-card-actions]").forEach((actions) => {
      const item = cart.find((entry) => Number(entry.id) === Number(actions.dataset.cardActions));
      const quantity = item ? item.qty : 0;
      const addButton = actions.querySelector("[data-card-add]");
      const controls = actions.querySelector("[data-card-quantity-control]");
      if (!addButton || !controls) return;
      addButton.hidden = quantity > 0;
      controls.hidden = quantity <= 0;
      controls.querySelector("[data-card-quantity]").textContent = quantity;
    });
  }

  grid.addEventListener("click", (event) => {
    if (event.target.closest("[data-retry-menu]")) {
      loadLiveCatalog();
      return;
    }
    const addButton = event.target.closest("[data-card-add]");
    const quantityButton = event.target.closest("[data-card-qty]");
    if (addButton || quantityButton) {
      event.stopPropagation();
      const id = Number((addButton || quantityButton).dataset.id || (addButton || quantityButton).dataset.cardAdd);
      const product = catalog.find((item) => Number(item.id) === id);
      if (!product || !product.isAvailable) return;
      let cart = getCart();
      const change = quantityButton ? Number(quantityButton.dataset.cardQty) : 1;
      if (change > 0) {
        const desiredCanteen = product.canteenId || "canteen_1";
        const conflict = cart.find((entry) => (entry.canteenId || entry.canteen_id || "canteen_1") !== desiredCanteen);
        if (conflict) {
          const otherName = conflict.canteenName || conflict.canteen_name || "another canteen";
          const nextName = product.canteenName || "this canteen";
          const confirmed = window.confirm(
            `Your tray has items from ${otherName}. Start a new tray for ${nextName} so payment settles directly to ${nextName}?`
          );
          if (!confirmed) return;
          cart = [];
        }
      }
      const item = cart.find((entry) => Number(entry.id) === id);
      if (item) item.qty += change;
      else if (change > 0) {
        cart.push({
          ...product,
          canteenId: product.canteenId || "canteen_1",
          canteenName: product.canteenName || "",
          qty: change
        });
      }
      const saved = saveCart(cart.filter((entry) => entry.qty > 0));
      if (saved && change > 0 && window.trayNotify) window.trayNotify("Good choice! Added to your tray.");
    }
  });

  document.getElementById("open-cart").addEventListener("click", (event) => {
    event.preventDefault();
    drawer.classList.add("open");
  });
  document.getElementById("close-cart").addEventListener("click", () => drawer.classList.remove("open"));
  const searchForm = document.querySelector(".search");
  const suggestionList = document.getElementById("menu-suggestions");

  function renderSuggestions(query) {
    const trimmed = query.trim();
    if (!trimmed || catalogLoading || catalogError) {
      suggestionList.hidden = true;
      suggestionList.innerHTML = "";
      return;
    }
    const matches = catalog
      .filter((item) => activeCanteen === "all" || (item.canteenId || "canteen_1") === activeCanteen)
      .map((item) => ({ item, score: searchScore(item, trimmed) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    suggestionList.hidden = false;
    suggestionList.innerHTML = matches.length
      ? matches.map(({ item }) => `
        <button class="search-suggestion" type="button" role="option" data-suggestion-id="${escapeHtml(item.id)}">
          ${item.image ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy">` : ""}
          <span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.category)}${item.canteenName ? ` · ${escapeHtml(item.canteenName)}` : ""}</small></span>
          <b>${rupees(item.price)}</b>
        </button>`).join("")
      : '<p class="search-no-results">Couldn’t find that craving. Try another dish.</p>';
  }

  function selectSuggestion(button) {
    if (!button) return;
    window.location.href = `./student/product.html?id=${encodeURIComponent(button.dataset.suggestionId)}`;
  }

  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    suggestionList.hidden = true;
    activeCategory = "All";
    document.querySelectorAll(".category-nav a").forEach((entry) =>
      entry.classList.toggle("active", entry.dataset.navCategory === "All")
    );
    renderCatalog();
    document.getElementById("popular").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  searchInput.addEventListener("input", () => {
    renderSuggestions(searchInput.value);
    if (searchInput.value.trim()) {
      activeCategory = "All";
      document.querySelectorAll(".category-nav a").forEach((entry) =>
        entry.classList.toggle("active", entry.dataset.navCategory === "All")
      );
    }
    renderCatalog();
  });
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" && !suggestionList.hidden) {
      const firstSuggestion = suggestionList.querySelector("[data-suggestion-id]");
      if (firstSuggestion) {
        event.preventDefault();
        firstSuggestion.focus();
      }
    } else if (event.key === "Escape") {
      suggestionList.hidden = true;
    }
  });
  suggestionList.addEventListener("click", (event) => {
    selectSuggestion(event.target.closest("[data-suggestion-id]"));
  });
  suggestionList.addEventListener("keydown", (event) => {
    const buttons = Array.from(suggestionList.querySelectorAll("[data-suggestion-id]"));
    const currentIndex = buttons.indexOf(document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex = (currentIndex + direction + buttons.length) % buttons.length;
      if (buttons[nextIndex]) buttons[nextIndex].focus();
    } else if (event.key === "Escape") {
      suggestionList.hidden = true;
      searchInput.focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      selectSuggestion(buttons[currentIndex]);
    }
  });
  document.addEventListener("click", (event) => {
    if (!searchForm.contains(event.target)) suggestionList.hidden = true;
  });

  document.getElementById("canteen-filter")?.addEventListener("change", (event) => {
    activeCanteen = event.target.value || "all";
    if (activeCanteen !== "all" && activeCategory !== "All" && activeCategory !== "Featured") {
      const hasInCanteen = catalog.some(
        (item) => (item.canteenId || "canteen_1") === activeCanteen && item.category === activeCategory
      );
      if (!hasInCanteen) {
        activeCategory = "All";
        document.querySelectorAll(".category-nav a").forEach((link) =>
          link.classList.toggle("active", link.dataset.navCategory === "All")
        );
      }
    }
    renderCategoryRail();
    renderHero();
    renderCatalog();
  });

  document.getElementById("availability-filter").addEventListener("change", renderCatalog);
  document.getElementById("diet-filter").addEventListener("change", (event) => {
    if (event.target.value !== "all") {
      activeCategory = "All";
      document.querySelectorAll(".category-nav a").forEach((entry) =>
        entry.classList.toggle("active", entry.dataset.navCategory === "All")
      );
    }
    renderCatalog();
  });
  document.getElementById("clear-search").addEventListener("click", () => {
    document.querySelector(".search input").value = "";
    suggestionList.hidden = true;
    document.getElementById("availability-filter").value = "all";
    document.getElementById("diet-filter").value = "all";
    const canteenSelect = document.getElementById("canteen-filter");
    if (canteenSelect) canteenSelect.value = "all";
    activeCanteen = "all";
    activeMood = "";
    document.getElementById("clear-mood").hidden = true;
    document.querySelectorAll("[data-mood]").forEach((button) => button.classList.remove("active"));
    activeCategory = "Featured";
    document.querySelectorAll(".category-nav a").forEach((entry) =>
      entry.classList.toggle("active", entry.dataset.navCategory === "Featured")
    );
    renderCategoryRail();
    renderHero();
    renderCatalog();
  });

  document.querySelector(".category-nav").addEventListener("click", (event) => {
    const link = event.target.closest("[data-nav-category]");
    if (!link) return;
    const category = link.dataset.navCategory;
    if (category === "My Orders" || category === "Games") return;
    event.preventDefault();
    activeCategory = category;
    activeMood = "";
    document.getElementById("clear-mood").hidden = true;
    document.querySelectorAll("[data-mood]").forEach((button) => button.classList.remove("active"));
    document.querySelector(".search input").value = "";
    document.querySelectorAll(".category-nav a").forEach((entry) => entry.classList.toggle("active", entry === link));
    renderCatalog();
    document.getElementById("popular").scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("category-rail").addEventListener("click", (event) => {
    const tile = event.target.closest("[data-category]");
    if (!tile) return;
    activeCategory = tile.dataset.category;
    activeMood = "";
    document.getElementById("clear-mood").hidden = true;
    document.querySelectorAll("[data-mood]").forEach((button) => button.classList.remove("active"));
    searchInput.value = "";
    document.querySelectorAll(".category-nav a").forEach((link) =>
      link.classList.toggle("active", link.dataset.navCategory === activeCategory)
    );
    renderCatalog();
    document.getElementById("popular").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  document.getElementById("mood-choices").addEventListener("click", (event) => {
    const button = event.target.closest("[data-mood]");
    if (!button) return;
    activeMood = activeMood === button.dataset.mood ? "" : button.dataset.mood;
    activeCategory = "All";
    searchInput.value = "";
    document.getElementById("clear-mood").hidden = !activeMood;
    document.querySelectorAll("[data-mood]").forEach((choice) => {
      const pressed = choice.dataset.mood === activeMood;
      choice.classList.toggle("active", pressed);
      choice.setAttribute("aria-pressed", String(pressed));
    });
    document.querySelectorAll(".category-nav a").forEach((link) =>
      link.classList.toggle("active", link.dataset.navCategory === "All")
    );
    renderCatalog();
    document.getElementById("popular").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  document.getElementById("clear-mood").addEventListener("click", () => {
    activeMood = "";
    document.querySelectorAll("[data-mood]").forEach((button) => button.classList.remove("active"));
    document.getElementById("clear-mood").hidden = true;
    renderCatalog();
  });

  function showAllMenu(event) {
    event.preventDefault();
    activeCategory = "All";
    activeMood = "";
    searchInput.value = "";
    document.getElementById("clear-mood").hidden = true;
    document.querySelectorAll("[data-mood]").forEach((button) => button.classList.remove("active"));
    document.querySelectorAll(".category-nav a").forEach((link) =>
      link.classList.toggle("active", link.dataset.navCategory === "All")
    );
    renderCatalog();
    document.getElementById("popular").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  document.querySelectorAll("[data-browse-all]").forEach((link) =>
    link.addEventListener("click", showAllMenu)
  );

  let lastSuggestedId = null;
  let suggestedHistory = [];

  document.getElementById("surprise-me").addEventListener("click", () => {
    const visibleIds = new Set(Array.from(grid.querySelectorAll(".food-card"), (card) => String(card.dataset.id)));
    const visibleAvailable = catalog.filter((item) => item.isAvailable && visibleIds.has(String(item.id)));
    const result = document.getElementById("roulette-result");
    if (!visibleAvailable.length) {
      result.innerHTML = '<div class="roulette-placeholder"><span>!</span></div><p>No available dishes match those filters. Clear filters and try again.</p>';
      result.classList.add("is-revealed");
      return;
    }

    let pool = visibleAvailable;
    if (pool.length === 1 && String(pool[0].id) === lastSuggestedId) {
      const allAvailable = catalog.filter((item) => item.isAvailable);
      if (allAvailable.length > 1) {
        pool = allAvailable;
      }
    }

    let fresh = pool.filter((item) => !suggestedHistory.includes(String(item.id)));
    if (!fresh.length) {
      suggestedHistory = [];
      fresh = pool.filter((item) => String(item.id) !== lastSuggestedId);
      if (!fresh.length) fresh = pool;
    }

    const item = fresh[Math.floor(Math.random() * fresh.length)];
    lastSuggestedId = String(item.id);
    suggestedHistory.push(lastSuggestedId);

    result.innerHTML = `
      <a class="roulette-dish" href="./student/product.html?id=${encodeURIComponent(item.id)}">
        ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}">` : ""}
        <span class="roulette-dish-info"><small>Your pick</small><strong>${escapeHtml(item.name)}</strong><b>${rupees(item.price)}</b></span>
      </a>`;
    result.classList.remove("is-revealed");
    requestAnimationFrame(() => result.classList.add("is-revealed"));
  });

  mobileCartButton.addEventListener("click", () => drawer.classList.add("open"));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer.classList.contains("open")) {
      drawer.classList.remove("open");
      document.getElementById("open-cart").focus();
    }
  });

  document.getElementById("cart-items").addEventListener("click", (event) => {
    const button = event.target.closest("[data-qty]");
    if (!button) return;
    const cart = getCart();
    const item = cart.find((entry) => Number(entry.id) === Number(button.dataset.id));
    if (!item) return;
    item.qty += Number(button.dataset.qty);
    saveCart(cart.filter((entry) => entry.qty > 0));
  });

  document.addEventListener("error", (event) => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.classList.contains("food-card-image")) {
      img.style.display = "none";
      img.closest(".food-card-image-wrap")?.classList.add("food-image-unavailable");
    }
  }, true);

  const SNAPSHOT_KEY = "trayup-menu-snapshot-v1";
  const SNAPSHOT_TTL_MS = 120000;

  function hydrateCatalogSnapshot() {
    try {
      const raw = window.sessionStorage?.getItem(SNAPSHOT_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length) return false;
      if (Date.now() - Number(parsed.savedAt || 0) > SNAPSHOT_TTL_MS) return false;
      catalog = parsed.items;
      catalogLoading = false;
      catalogError = "";
      populateCanteenFilter();
      renderCategoryRail();
      renderHero();
      renderCatalog();
      return true;
    } catch (_) {
      return false;
    }
  }

  function saveCatalogSnapshot(items) {
    try {
      window.sessionStorage?.setItem(SNAPSHOT_KEY, JSON.stringify({ savedAt: Date.now(), items }));
    } catch (_) {}
  }

  async function loadLiveCatalog() {
    const hadSnapshot = hydrateCatalogSnapshot();
    if (!hadSnapshot) {
      catalogLoading = true;
      catalogError = "";
      renderHero();
      renderCatalog();
    }

    if (!window.trayCatalog?.list) {
      catalogLoading = false;
      catalogError = "Menu service is unavailable right now.";
      renderCatalog();
      return;
    }

    try {
      const liveItems = await window.trayCatalog.list();
      if (!Array.isArray(liveItems)) {
        throw new Error("The canteen returned an invalid menu response.");
      }
      const demoProducts = window.trayDemoData?.products || [];
      const demoByKey = new Map(
        demoProducts.map((item) => [`${String(item.name || "").toLowerCase()}::${String(item.category || "").toLowerCase()}`, item])
      );
      const demoByName = new Map(
        demoProducts.map((item) => [String(item.name || "").toLowerCase(), item])
      );
      catalog = liveItems.map((live, index) => {
        const key = `${String(live.name || "").toLowerCase()}::${String(live.category || "").toLowerCase()}`;
        const enrichment = demoByKey.get(key) || demoByName.get(String(live.name || "").toLowerCase()) || {};
        return {
          ...enrichment,
          ...live,
          id: live.id,
          name: live.name,
          category: live.category || enrichment.category || "Snacks",
          price: live.price,
          image: live.image || enrichment.image || "",
          description: live.description || enrichment.description || "",
          isAvailable: Boolean(live.isAvailable),
          isVeg: typeof live.isVeg === "boolean" ? live.isVeg : Boolean(enrichment.isVeg ?? true),
          canteenId: live.canteenId || "canteen_1",
          canteenName: live.canteenName || "",
          isFeatured: Boolean(live.isFeatured ?? enrichment.isFeatured ?? enrichment.isPopular ?? (index < 6))
        };
      });
      const canteenGroups = new Map();
      catalog.forEach((item) => {
        const cid = item.canteenId || "canteen_1";
        if (!canteenGroups.has(cid)) canteenGroups.set(cid, []);
        canteenGroups.get(cid).push(item);
      });
      canteenGroups.forEach((items) => {
        if (items.length && !items.some((item) => item.isFeatured && item.isAvailable)) {
          items.filter((item) => item.isAvailable).slice(0, 6).forEach((item) => { item.isFeatured = true; });
        }
      });
      saveCatalogSnapshot(catalog);
      catalogLoading = false;
      catalogError = "";
      populateCanteenFilter();
      renderCategoryRail();
      renderHero();
      renderCatalog();
    } catch (error) {
      if (!hadSnapshot) {
        catalog = [];
        catalogLoading = false;
        catalogError = error?.message || "Please check your connection and try again.";
        renderCategoryRail();
        renderHero();
        renderCatalog();
      }
    }
  }

  async function loadCanteenClosedNotice() {
    const banner = document.getElementById("canteen-closed-banner");
    if (!banner) return;
    try {
      const status = (typeof trayApi !== "undefined" && trayApi.get)
        ? await trayApi.get("/canteen/status")
        : await fetch("/api/canteen/status", { headers: { Accept: "application/json" } }).then((r) => (r.ok ? r.json() : null));
      if (!status) return;
      const open = status.is_open !== undefined ? Boolean(status.is_open) : Boolean(status.is_accepting_orders !== false);
      if (!open) {
        const msg = status.message || status.closed_message || status.closed_reason || "We're not taking new orders, payments, or games at the moment. Check back in a bit.";
        banner.innerHTML = `
          <div class="canteen-status-media">
            <picture>
              <source media="(max-width: 559px)" srcset="/assets/cat-closed-v.jpg" />
              <img src="/assets/cat-closed-h.jpg" alt="Canteen is closed right now" />
            </picture>
          </div>
          <strong class="canteen-status-title">Canteen is closed right now</strong>
          <p class="canteen-status-desc">${escapeHtml(msg)}</p>
          <p class="canteen-status-paid">Already paid? Your order is still being made and will be ready for pickup as usual.</p>
          <div class="canteen-status-actions">
            <a href="/student/tracking.html" class="canteen-status-btn canteen-status-btn-primary">Check My Order</a>
            <button type="button" class="canteen-status-btn canteen-status-btn-secondary" data-canteen-reload>Reload</button>
          </div>
        `;
        const reloadBtn = banner.querySelector("[data-canteen-reload]");
        if (reloadBtn) reloadBtn.addEventListener("click", () => window.location.reload());
        banner.hidden = false;
      } else {
        banner.hidden = true;
        banner.innerHTML = "";
      }
    } catch (_) {}
  }

  renderCart();
  loadLiveCatalog();
  loadCanteenClosedNotice();
})();
