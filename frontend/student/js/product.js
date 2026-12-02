(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function getCart() {
    return typeof trayStorage.getCart === "function"
      ? trayStorage.getCart()
      : trayStorage.get("trayup-cart", []);
  }

  function updateHeaderCartCount() {
    const cartCountEl = document.getElementById("cart-count");
    if (cartCountEl) {
      cartCountEl.textContent = getCart().reduce((sum, item) => sum + Number(item.qty || 0), 0);
    }
  }

  updateHeaderCartCount();
  document.getElementById("open-cart")?.addEventListener("click", () => {
    window.location.href = "./cart.html";
  });
  document.querySelector(".search")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = document.querySelector(".search input")?.value.trim() || "";
    window.location.href = `../index.html?search=${encodeURIComponent(query)}`;
  });
  document.querySelector(".category-nav")?.addEventListener("click", (event) => {
    const link = event.target.closest("[data-nav-category]");
    if (!link || link.dataset.navCategory === "My Orders") return;
    event.preventDefault();
    window.location.href = `../index.html?category=${encodeURIComponent(link.dataset.navCategory)}`;
  });

  const helpButton = document.getElementById("product-help-button");
  const helpDetails = document.getElementById("product-help-details");
  helpButton?.addEventListener("click", () => {
    const expanded = helpButton.getAttribute("aria-expanded") === "true";
    helpButton.setAttribute("aria-expanded", String(!expanded));
    helpDetails.hidden = expanded;
    helpButton.textContent = expanded ? "Show help" : "Hide help";
  });

  const productId = Number(new URLSearchParams(window.location.search).get("id"));
  const detailGrid = document.querySelector(".product-detail-grid");
  const mobileActions = document.querySelector(".product-mobile-actions");
  const relatedSection = document.querySelector(".related-products");
  const storySection = document.querySelector(".product-story");

  function showProductState(title, message, canRetry) {
    document.title = `${title} — TrayUP`;
    if (mobileActions) mobileActions.hidden = true;
    if (relatedSection) relatedSection.hidden = true;
    if (storySection) storySection.hidden = true;
    detailGrid.innerHTML = `
      <div class="empty-state" role="alert" style="grid-column:1/-1">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:12px">
          ${canRetry ? '<button class="btn btn-primary" type="button" id="retry-product-load">Try again</button>' : ""}
          <a class="btn btn-secondary" href="../index.html">Back to menu</a>
        </div>
      </div>`;
    if (canRetry) {
      document.getElementById("retry-product-load")?.addEventListener("click", () => loadProduct());
    }
  }

  if (!Number.isSafeInteger(productId) || productId < 1) {
    showProductState("Dish not found", "Please choose an item from the live canteen menu.", false);
    return;
  }

  let currentProduct = null;
  let controlsBound = false;
  let activeImage = 0;
  let galleryViews = [];

  const galleryTrack = document.getElementById("product-gallery-track");
  const thumbnails = document.getElementById("product-gallery-thumbnails");

  function updateGallery(index) {
    if (!galleryViews.length) return;
    activeImage = Math.max(0, Math.min(galleryViews.length - 1, index));
    galleryTrack.scrollTo({ left: activeImage * galleryTrack.clientWidth, behavior: "smooth" });
    thumbnails.querySelectorAll("[data-gallery-index]").forEach((button, buttonIndex) => {
      button.classList.toggle("active", buttonIndex === activeImage);
      button.setAttribute("aria-pressed", String(buttonIndex === activeImage));
    });
  }

  function ensureSingleCanteenCart(cart, targetCanteenId, targetCanteenName) {
    const desired = targetCanteenId || "canteen_1";
    const conflict = cart.find((entry) => (entry.canteenId || entry.canteen_id || "canteen_1") !== desired);
    if (!conflict) return cart;
    const otherName = conflict.canteenName || conflict.canteen_name || "another canteen";
    const nextName = targetCanteenName || "this canteen";
    const replace = window.confirm(
      `Your tray currently has items from ${otherName}. Replace your tray with items from ${nextName} so payment goes 100% directly to the right vendor?`
    );
    if (!replace) return null;
    return [];
  }

  function addProductToCart() {
    if (!currentProduct) return false;
    const rawCart = getCart();
    const cart = ensureSingleCanteenCart(rawCart, currentProduct.canteenId, currentProduct.canteenName);
    if (cart === null) return "cancelled";
    const existing = cart.find((item) => Number(item.id) === Number(currentProduct.id));
    if (existing) {
      existing.qty += 1;
      existing.canteenId = currentProduct.canteenId || "canteen_1";
      existing.canteenName = currentProduct.canteenName || "";
    } else {
      cart.push({
        ...currentProduct,
        canteenId: currentProduct.canteenId || "canteen_1",
        canteenName: currentProduct.canteenName || "",
        qty: 1
      });
    }
    const saved = trayStorage.set("trayup-cart", cart);
    updateHeaderCartCount();
    return saved;
  }

  function addProduct() {
    if (!currentProduct?.isAvailable) return;
    const result = addProductToCart();
    if (result === "cancelled") return;
    if (!result) {
      trayNotify("Could not save your cart in browser storage.");
      return;
    }
    trayNotify(`${currentProduct.name} added to your cart`);
  }

  function orderProduct() {
    if (!currentProduct?.isAvailable) return;
    const result = addProductToCart();
    if (result === "cancelled") return;
    if (!result) {
      trayNotify("Could not save your cart in browser storage.");
      return;
    }
    window.location.href = "./checkout.html?mode=now";
  }

  // Pre-order: check the window before the dish goes into the cart, so a closed window
  // leaves the cart as it was.
  async function preorderProduct() {
    if (!currentProduct?.isAvailable) return;
    const buttons = ["preorder-product", "mobile-preorder-product"].map((id) => document.getElementById(id)).filter(Boolean);
    buttons.forEach((button) => { button.disabled = true; });
    try {
      const check = await trayPickup.checkOrderType(trayPickup.PREORDER);
      if (!check.ok) {
        trayNotify(check.message);
        return;
      }
      const result = addProductToCart();
      if (result === "cancelled") return;
      if (!result) {
        trayNotify("Could not save your cart in browser storage.");
        return;
      }
      window.location.href = "./checkout.html?mode=preorder";
    } finally {
      buttons.forEach((button) => { button.disabled = !currentProduct?.isAvailable; });
    }
  }

  function bindInteractiveControls() {
    if (controlsBound) return;
    controlsBound = true;

    galleryTrack.addEventListener("error", (event) => {
      const img = event.target;
      if (img instanceof HTMLImageElement) {
        img.style.display = "none";
        img.parentElement?.classList.add("food-image-unavailable");
      }
    }, true);

    galleryTrack.addEventListener("scroll", () => {
      if (!galleryTrack.clientWidth) return;
      const index = Math.round(galleryTrack.scrollLeft / galleryTrack.clientWidth);
      if (index === activeImage || index < 0 || index >= galleryViews.length) return;
      activeImage = index;
      thumbnails.querySelectorAll("[data-gallery-index]").forEach((button, buttonIndex) => {
        button.classList.toggle("active", buttonIndex === activeImage);
        button.setAttribute("aria-pressed", String(buttonIndex === activeImage));
      });
    }, { passive: true });

    thumbnails.addEventListener("click", (event) => {
      const button = event.target.closest("[data-gallery-index]");
      if (button) updateGallery(Number(button.dataset.galleryIndex));
    });
    document.querySelector("[data-gallery-previous]")?.addEventListener("click", () => updateGallery(activeImage - 1));
    document.querySelector("[data-gallery-next]")?.addEventListener("click", () => updateGallery(activeImage + 1));

    document.getElementById("add-product")?.addEventListener("click", addProduct);
    document.getElementById("order-product")?.addEventListener("click", orderProduct);
    document.getElementById("mobile-add-product")?.addEventListener("click", addProduct);
    document.getElementById("mobile-order-product")?.addEventListener("click", orderProduct);
    document.getElementById("preorder-product")?.addEventListener("click", preorderProduct);
    document.getElementById("mobile-preorder-product")?.addEventListener("click", preorderProduct);

    const relatedTrack = document.getElementById("related-product-track");
    document.querySelector("[data-related-previous]")?.addEventListener("click", () => {
      relatedTrack.scrollBy({ left: -relatedTrack.clientWidth * 0.8, behavior: "smooth" });
    });
    document.querySelector("[data-related-next]")?.addEventListener("click", () => {
      relatedTrack.scrollBy({ left: relatedTrack.clientWidth * 0.8, behavior: "smooth" });
    });
  }

  function renderProduct(product) {
    currentProduct = product;
    bindInteractiveControls();

    const galleryImages = [product.image, ...(Array.isArray(product.images) ? product.images : [])]
      .filter((image) => typeof image === "string" && image.trim())
      .filter((image, index, images) => images.indexOf(image) === index);
    galleryViews = galleryImages.map((image, index) => ({
      label: galleryImages.length === 1 ? "Food photo" : `Food photo ${index + 1}`,
      image
    }));
    activeImage = 0;

    document.querySelectorAll(".gallery-arrow").forEach((button) => {
      button.hidden = galleryViews.length < 2;
    });
    thumbnails.hidden = galleryViews.length < 2;

    if (galleryViews.length) {
      galleryTrack.innerHTML = galleryViews.map((view, index) => `
        <figure class="product-gallery-slide">
          <img src="${escapeHtml(view.image)}" alt="${escapeHtml(product.name)} — ${escapeHtml(view.label)}" loading="eager" ${index ? "" : 'fetchpriority="high"'}>
          <figcaption>${escapeHtml(view.label)}</figcaption>
        </figure>
      `).join("");
      thumbnails.innerHTML = galleryViews.map((view, index) => `
        <button class="product-gallery-thumbnail${index === 0 ? " active" : ""}" type="button" data-gallery-index="${index}" aria-label="${escapeHtml(view.label)}" aria-pressed="${index === 0}">
          <img src="${escapeHtml(view.image)}" alt="" loading="eager">
        </button>
      `).join("");
    } else {
      galleryTrack.innerHTML = `
        <figure class="product-gallery-slide food-image-unavailable">
          <figcaption>${escapeHtml(product.name)}</figcaption>
        </figure>`;
      thumbnails.innerHTML = "";
    }

    document.title = `${product.name} — TrayUP`;
    document.getElementById("product-category").textContent = product.category || "Menu";
    document.getElementById("breadcrumb-name").textContent = product.name;
    document.getElementById("product-category-label").textContent = product.category || "Menu";

    const rating = Number(product.rating);
    const reviewCount = Number(product.review_count ?? product.reviewCount);
    const ratingElement = document.getElementById("product-rating");
    if (Number.isFinite(rating) && rating > 0 && reviewCount > 0) {
      ratingElement.hidden = false;
      ratingElement.textContent = `★ ${rating.toFixed(1)} (${reviewCount})`;
    } else {
      ratingElement.hidden = true;
    }

    document.getElementById("product-name").textContent = product.name;
    document.getElementById("story-product-name").textContent = product.name;
    document.getElementById("product-description").textContent =
      product.description || "Freshly prepared at the campus canteen counter.";

    const dietDot = document.getElementById("product-diet-dot");
    dietDot.classList.remove("is-veg", "is-non-veg");
    dietDot.classList.add(product.isVeg ? "is-veg" : "is-non-veg");
    const dietLabel = product.dietType === "egg" ? "Contains egg" : product.isVeg ? "Vegetarian" : "Non-vegetarian";
    const canteenSuffix = product.canteenName ? ` · ${product.canteenName}` : "";
    document.getElementById("product-availability").textContent =
      `${dietLabel} · ${product.isAvailable ? "Listed on menu" : "Currently unavailable"}${canteenSuffix}`;

    const serviceNotes = document.querySelector(".product-service-notes");
    if (serviceNotes) {
      serviceNotes.innerHTML = product.canteenName
        ? `<span>${escapeHtml(product.canteenName)} pickup</span><span>Direct vendor UPI · ₹0 extra fee</span>`
        : `<span>Campus canteen pickup</span><span>Direct vendor UPI · ₹0 extra fee</span>`;
    }

    const formattedPrice = `₹${Number(product.price).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    document.getElementById("product-price").textContent = formattedPrice;
    document.getElementById("mobile-product-price").textContent = formattedPrice;

    const ingredients = Array.isArray(product.ingredients) && product.ingredients.length
      ? product.ingredients
      : ["Prepared fresh to order — confirm ingredients and allergens at the canteen counter."];
    document.getElementById("product-ingredients").innerHTML =
      ingredients.map((ingredient) => `<li>${escapeHtml(ingredient)}</li>`).join("");
    const ingredientCount = Array.isArray(product.ingredients) ? product.ingredients.length : 0;
    document.getElementById("product-ingredient-count").textContent = ingredientCount
      ? `${ingredientCount} ${ingredientCount === 1 ? "ingredient" : "ingredients"}`
      : "Ingredients vary by batch";

    document.getElementById("product-history").textContent =
      product.history || product.description || "Prepared fresh for campus pickup.";
    document.getElementById("product-preparation").textContent =
      product.preparation || "Made fresh by the kitchen team once your order is confirmed.";

    const recipeSection = document.getElementById("product-recipe-section");
    if (Array.isArray(product.recipeSteps) && product.recipeSteps.length) {
      document.getElementById("product-recipe-steps").innerHTML =
        product.recipeSteps.map((step) => `<li>${escapeHtml(step)}</li>`).join("");
      recipeSection.hidden = false;
    } else {
      recipeSection.hidden = true;
    }

    const nutritionFacts = [
      { key: "energy", label: "Energy", unit: "kcal", decimals: 0 },
      { key: "protein", label: "Protein", unit: "g", decimals: 1 },
      { key: "carbohydrates", label: "Carbohydrates", unit: "g", decimals: 1 },
      { key: "fat", label: "Total fat", unit: "g", decimals: 1 },
      { key: "fiber", label: "Dietary fiber", unit: "g", decimals: 1 },
      { key: "sugars", label: "Total sugars", unit: "g", decimals: 1 },
      { key: "sodium", label: "Sodium", unit: "mg", decimals: 0 }
    ];
    const availableNutrition = nutritionFacts.filter(({ key }) =>
      Number.isFinite(product.nutrition?.[key]) && product.nutrition[key] > 0
    );
    const nutritionSection = document.getElementById("product-nutrition-section");
    if (availableNutrition.length) {
      document.getElementById("product-nutrition-facts").innerHTML = availableNutrition.map(({ key, label, unit, decimals }) => `
        <div><dt>${label}</dt><dd>${Number(product.nutrition[key]).toFixed(decimals)} <span>${unit}</span></dd></div>
      `).join("");
      nutritionSection.hidden = false;
    } else {
      nutritionSection.hidden = true;
    }

    ["add-product", "order-product", "preorder-product", "mobile-add-product", "mobile-order-product", "mobile-preorder-product"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = !product.isAvailable;
    });
  }

  function renderRelatedProducts(liveList, product) {
    const items = Array.isArray(liveList) ? liveList : [];
    const sameCanteen = items.filter((item) =>
      Number(item.id) !== Number(product.id) &&
      (item.canteenId || "canteen_1") === (product.canteenId || "canteen_1")
    );
    const related = sameCanteen
      .filter((item) => item.category === product.category)
      .concat(sameCanteen.filter((item) => item.category !== product.category))
      .slice(0, 8);
    if (!related.length) {
      if (relatedSection) relatedSection.hidden = true;
      return;
    }
    if (relatedSection) relatedSection.hidden = false;
    const demoProducts = window.trayDemoData?.products || [];
    document.getElementById("related-product-track").innerHTML = related.map((item) => {
      const enrichment = demoProducts.find((entry) =>
        String(entry.name || "").toLowerCase() === String(item.name || "").toLowerCase()
      );
      const image = item.image || enrichment?.image || "";
      return `
        <a class="related-product-card" href="./product.html?id=${encodeURIComponent(item.id)}">
          ${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(item.name)}" loading="lazy">` : ""}
          <span class="eyebrow">${escapeHtml(item.category)}</span>
          <strong>${escapeHtml(item.name)}</strong>
          <span class="related-product-price">₹${Number(item.price).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
        </a>`;
    }).join("");
  }

  async function loadProduct() {
    document.getElementById("product-name").textContent = "Loading dish…";
    try {
      const liveItem = await window.trayCatalog.get(productId);
      if (!liveItem) {
        showProductState("Dish not found", "This item is no longer listed on the canteen menu.", false);
        return;
      }
      const demoProducts = window.trayDemoData?.products || [];
      const enrichment = demoProducts.find((entry) =>
        String(entry.name || "").toLowerCase() === String(liveItem.name || "").toLowerCase()
      ) || {};
      const merged = {
        ...enrichment,
        ...liveItem,
        id: liveItem.id,
        name: liveItem.name,
        category: liveItem.category || enrichment.category || "Menu",
        description: liveItem.description || enrichment.description || "",
        price: liveItem.price,
        image: liveItem.image || enrichment.image || "",
        images: liveItem.image ? [liveItem.image] : (enrichment.images || []),
        isAvailable: Boolean(liveItem.isAvailable),
        isVeg: typeof liveItem.isVeg === "boolean" ? liveItem.isVeg : Boolean(enrichment.isVeg ?? true),
        canteenId: liveItem.canteenId || "canteen_1",
        canteenName: liveItem.canteenName || ""
      };
      renderProduct(merged);

      window.trayCatalog.list().then((allItems) => {
        renderRelatedProducts(allItems, merged);
      }).catch(() => {
        if (relatedSection) relatedSection.hidden = true;
      });
    } catch (error) {
      if (error && error.status === 404) {
        showProductState("Dish not found", "This item is no longer listed on the canteen menu.", false);
        return;
      }
      showProductState(
        "Could not load dish details",
        error?.message || "Please check your connection and try again.",
        true
      );
    }
  }

  loadProduct();
})();
