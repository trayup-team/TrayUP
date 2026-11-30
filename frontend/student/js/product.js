(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  const productId = Number(new URLSearchParams(window.location.search).get("id"));
  const galleryTrack = document.getElementById("product-gallery-track");
  const thumbnails = document.getElementById("product-gallery-thumbnails");
  const demoCatalog = Array.isArray(window.trayDemoData?.products) ? window.trayDemoData.products : [];
  let product = null;
  let allProducts = [];
  let galleryViews = [];
  let activeImage = 0;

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

  function updateCartBadge() {
    const count = getCart().reduce((sum, item) => sum + Number(item.qty || 0), 0);
    const badge = document.getElementById("cart-count");
    if (badge) badge.textContent = count;
  }

  function setActionsDisabled(disabled) {
    ["add-product", "order-product", "mobile-add-product", "mobile-order-product"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = disabled;
    });
  }

  function showProductError(title, message, allowRetry) {
    setActionsDisabled(true);
    document.getElementById("product-name").textContent = title;
    document.getElementById("product-description").textContent = message;
    galleryTrack.innerHTML = `
      <div class="empty-state" role="alert">
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(message)}</p>
        ${allowRetry ? '<button class="btn btn-secondary" type="button" id="retry-product-load">Try again</button>' : '<a class="btn btn-primary" href="../index.html">Back to menu</a>'}
      </div>`;
    const retryBtn = document.getElementById("retry-product-load");
    if (retryBtn) retryBtn.addEventListener("click", loadProduct);
  }

  function enrichWithEditorialMetadata(liveItem) {
    // Only enrich optional editorial copy (history/preparation/steps) if the server item did not provide them.
    // Never use demo data to decide whether a product exists, its price, its name, or its availability.
    const match = demoCatalog.find((entry) =>
      String(entry.name || "").trim().toLowerCase() === String(liveItem.name || "").trim().toLowerCase()
    ) || {};
    return {
      ...liveItem,
      history: liveItem.history || match.history || liveItem.description || "",
      preparation: liveItem.preparation || match.preparation || "Prepared fresh to order in the campus canteen kitchen.",
      ingredients: Array.isArray(liveItem.ingredients) && liveItem.ingredients.length
        ? liveItem.ingredients
        : (Array.isArray(match.ingredients) ? match.ingredients : []),
      recipeSteps: Array.isArray(liveItem.recipeSteps) && liveItem.recipeSteps.length
        ? liveItem.recipeSteps
        : (Array.isArray(match.recipeSteps) ? match.recipeSteps : []),
      image: liveItem.image || match.image || "",
      images: Array.isArray(liveItem.images) ? liveItem.images : []
    };
  }

  function updateGallery(index) {
    if (!galleryViews.length) return;
    activeImage = Math.max(0, Math.min(galleryViews.length - 1, index));
    galleryTrack.scrollTo({ left: activeImage * galleryTrack.clientWidth, behavior: "smooth" });
    thumbnails.querySelectorAll("[data-gallery-index]").forEach((button, buttonIndex) => {
      button.classList.toggle("active", buttonIndex === activeImage);
      button.setAttribute("aria-pressed", String(buttonIndex === activeImage));
    });
  }

  function renderProduct() {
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

    document.title = `${product.name} — TrayUP`;
    document.getElementById("product-category").textContent = product.category || "Menu";
    document.getElementById("breadcrumb-name").textContent = product.name;
    document.getElementById("product-category-label").textContent = product.category || "Menu";

    const rating = Number(product.rating);
    const reviewCount = Number(product.review_count ?? product.reviewCount);
    const ratingElement = document.getElementById("product-rating");
    if (Number.isFinite(rating) && rating > 0 && reviewCount > 0) {
      ratingElement.textContent = `★ ${rating.toFixed(1)} (${reviewCount})`;
      ratingElement.hidden = false;
    } else {
      ratingElement.hidden = true;
    }

    document.getElementById("product-name").textContent = product.name;
    document.getElementById("story-product-name").textContent = product.name;
    document.getElementById("product-description").textContent = product.description || "";
    const dietDot = document.getElementById("product-diet-dot");
    dietDot.classList.remove("is-veg", "is-non-veg");
    dietDot.classList.add(product.isVeg ? "is-veg" : "is-non-veg");
    const dietText = product.hasDiet === false ? "Campus kitchen" : (product.isVeg ? "Vegetarian" : "Non-vegetarian");
    document.getElementById("product-availability").textContent =
      `${dietText} · ${product.isAvailable ? "Listed on menu" : "Currently unavailable"}`;
    document.getElementById("product-price").textContent = `₹${Number(product.price).toLocaleString("en-IN")}`;
    document.getElementById("mobile-product-price").textContent = `₹${Number(product.price).toLocaleString("en-IN")}`;

    const ingredients = Array.isArray(product.ingredients) ? product.ingredients : [];
    document.getElementById("product-ingredients").innerHTML =
      ingredients.map((ingredient) => `<li>${escapeHtml(ingredient)}</li>`).join("");
    const ingredientCount = ingredients.length;
    document.getElementById("product-ingredient-count").textContent =
      `${ingredientCount} ${ingredientCount === 1 ? "ingredient" : "ingredients"}`;

    document.getElementById("product-history").textContent = product.history || product.description || "";
    document.getElementById("product-preparation").textContent = product.preparation || "";
    if (Array.isArray(product.recipeSteps) && product.recipeSteps.length) {
      document.getElementById("product-recipe-steps").innerHTML =
        product.recipeSteps.map((step) => `<li>${escapeHtml(step)}</li>`).join("");
      document.getElementById("product-recipe-section").hidden = false;
    } else {
      document.getElementById("product-recipe-section").hidden = true;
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
    if (availableNutrition.length) {
      document.getElementById("product-nutrition-facts").innerHTML = availableNutrition.map(({ key, label, unit, decimals }) => `
        <div><dt>${label}</dt><dd>${Number(product.nutrition[key]).toFixed(decimals)} <span>${unit}</span></dd></div>
      `).join("");
      document.getElementById("product-nutrition-section").hidden = false;
    } else {
      document.getElementById("product-nutrition-section").hidden = true;
    }

    galleryTrack.innerHTML = galleryViews.length ? galleryViews.map((view, index) => `
      <figure class="product-gallery-slide">
        <img src="${escapeHtml(view.image)}" alt="${escapeHtml(product.name)} — ${escapeHtml(view.label)}" loading="eager" ${index ? "" : "fetchpriority=\"high\""}>
        <figcaption>${escapeHtml(view.label)}</figcaption>
      </figure>
    `).join("") : `<div class="empty-state">No photo available for ${escapeHtml(product.name)}</div>`;

    thumbnails.innerHTML = galleryViews.map((view, index) => `
      <button class="product-gallery-thumbnail${index === 0 ? " active" : ""}" type="button" data-gallery-index="${index}" aria-label="${escapeHtml(view.label)}" aria-pressed="${index === 0}">
        <img src="${escapeHtml(view.image)}" alt="" loading="eager">
      </button>
    `).join("");

    setActionsDisabled(!product.isAvailable);
    renderRelatedProducts();
  }

  function renderRelatedProducts() {
    const relatedProducts = allProducts
      .filter((item) => item.id !== product.id && item.category === product.category)
      .concat(allProducts.filter((item) => item.id !== product.id && item.category !== product.category))
      .slice(0, 8);
    const track = document.getElementById("related-product-track");
    if (!track) return;
    track.innerHTML = relatedProducts.map((item) => `
      <a class="related-product-card" href="./product.html?id=${encodeURIComponent(item.id)}">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy">
        <span class="eyebrow">${escapeHtml(item.category)}</span>
        <strong>${escapeHtml(item.name)}</strong>
        <span class="related-product-price">₹${Number(item.price).toLocaleString("en-IN")}</span>
      </a>
    `).join("");
  }

  async function loadProduct() {
    if (!Number.isSafeInteger(productId) || productId < 1) {
      showProductError("Dish not found", "Please select a dish from the live canteen menu.", false);
      return;
    }
    setActionsDisabled(true);
    galleryTrack.innerHTML = '<div class="empty-state" role="status">Loading dish details…</div>';
    try {
      const liveItem = window.trayCatalog?.get
        ? await window.trayCatalog.get(productId)
        : (await trayApi.get(`/menu/${productId}`)).item;
      if (!liveItem || !liveItem.id) {
        showProductError("Dish not found", "This dish is no longer on the menu.", false);
        return;
      }
      const mapped = window.trayCatalog?.mapItem && !("price" in liveItem)
        ? window.trayCatalog.mapItem(liveItem)
        : liveItem;
      product = enrichWithEditorialMetadata(mapped);
      renderProduct();

      if (window.trayCatalog?.list) {
        window.trayCatalog.list().then((items) => {
          if (Array.isArray(items)) {
            allProducts = items.map(enrichWithEditorialMetadata);
            renderRelatedProducts();
          }
        }).catch(() => {});
      }
    } catch (error) {
      if (error && error.status === 404) {
        showProductError("Dish not found", "This dish could not be found on the live canteen menu.", false);
        return;
      }
      showProductError(
        "Could not load dish details",
        (error && error.message) || "Check your connection and try again.",
        true
      );
    }
  }

  const helpButton = document.getElementById("product-help-button");
  const helpDetails = document.getElementById("product-help-details");
  helpButton.addEventListener("click", () => {
    const expanded = helpButton.getAttribute("aria-expanded") === "true";
    helpButton.setAttribute("aria-expanded", String(!expanded));
    helpDetails.hidden = expanded;
    helpButton.textContent = expanded ? "Show help" : "Hide help";
  });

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
  document.querySelector("[data-gallery-previous]").addEventListener("click", () => updateGallery(activeImage - 1));
  document.querySelector("[data-gallery-next]").addEventListener("click", () => updateGallery(activeImage + 1));

  function addProductToCart() {
    if (!product) return false;
    const cart = getCart();
    const existing = cart.find((item) => item.id === product.id);
    if (existing) existing.qty += 1;
    else cart.push({ ...product, qty: 1 });
    const saved = trayStorage.set("trayup-cart", cart);
    updateCartBadge();
    return saved;
  }

  function addProduct() {
    if (!product || !product.isAvailable) return;
    if (!addProductToCart()) {
      trayNotify("Could not save your cart in browser storage.");
      return;
    }
    trayNotify(`${product.name} added to your cart`);
  }

  function orderProduct() {
    if (!product || !product.isAvailable) return;
    if (!addProductToCart()) {
      trayNotify("Could not save your cart in browser storage.");
      return;
    }
    window.location.href = "./checkout.html";
  }

  document.getElementById("add-product").addEventListener("click", addProduct);
  document.getElementById("order-product").addEventListener("click", orderProduct);
  document.getElementById("mobile-add-product").addEventListener("click", addProduct);
  document.getElementById("mobile-order-product").addEventListener("click", orderProduct);

  updateCartBadge();
  document.getElementById("open-cart").addEventListener("click", () => {
    window.location.href = "./cart.html";
  });

  document.querySelector(".search").addEventListener("submit", (event) => {
    event.preventDefault();
    const query = document.querySelector(".search input").value.trim();
    window.location.href = `../index.html?search=${encodeURIComponent(query)}`;
  });
  document.querySelector(".category-nav").addEventListener("click", (event) => {
    const link = event.target.closest("[data-nav-category]");
    if (!link || link.dataset.navCategory === "My Orders") return;
    event.preventDefault();
    window.location.href = `../index.html?category=${encodeURIComponent(link.dataset.navCategory)}`;
  });

  const relatedTrack = document.getElementById("related-product-track");
  document.querySelector("[data-related-previous]").addEventListener("click", () => {
    relatedTrack.scrollBy({ left: -relatedTrack.clientWidth * .8, behavior: "smooth" });
  });
  document.querySelector("[data-related-next]").addEventListener("click", () => {
    relatedTrack.scrollBy({ left: relatedTrack.clientWidth * .8, behavior: "smooth" });
  });

  loadProduct();
})();
