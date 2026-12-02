(function () {
  document.getElementById("app-header").innerHTML = trayComponents.header();

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
    }[character]));
  }

  const cartList = document.getElementById("cart-list");
  cartList.addEventListener("error", (event) => {
    const img = event.target;
    if (img instanceof HTMLImageElement) {
      img.style.display = "none";
      img.parentElement?.classList.add("cart-item-image-fallback");
    }
  }, true);

  function getCart() {
    return typeof trayStorage.getCart === "function"
      ? trayStorage.getCart()
      : trayStorage.get("trayup-cart", []);
  }

  function renderCart() {
    const cart = getCart();
    const total = cart.reduce((n, i) => n + i.price * i.qty, 0);
    const cartCount = document.getElementById("cart-count");
    if (cartCount) cartCount.textContent = cart.reduce((sum, item) => sum + Number(item.qty || 0), 0);
    document.getElementById("cart-total").textContent = "₹" + total.toLocaleString("en-IN");
    document.getElementById("cart-foot").hidden = !cart.length;
    cartList.innerHTML = cart.length ? cart.map((i) => `
 <article class="cart-page-item">
   <img src="${escapeHtml(i.image || "")}" alt="" loading="lazy">
   <div class="cart-page-item-info"><strong>${escapeHtml(i.name)}</strong><span class="cart-page-unit-price">₹${Number(i.price).toLocaleString("en-IN")} each</span>
     <div class="qty-control">
       <button type="button" data-delta="-1" data-id="${Number(i.id)}" aria-label="Remove one ${escapeHtml(i.name)}">−</button>
       <span aria-live="polite">${Number(i.qty) || 0}</span>
       <button type="button" data-delta="1" data-id="${Number(i.id)}" aria-label="Add one ${escapeHtml(i.name)}">+</button>
     </div>
   </div>
   <div class="cart-page-line-total"><strong>₹${(Number(i.price) * Number(i.qty)).toLocaleString("en-IN")}</strong><button type="button" data-remove="${Number(i.id)}">Remove</button></div>
 </article>`).join("") : `<div class="empty-state cart-empty-state"><span class="cart-empty-icon" aria-hidden="true">＋</span><h2>Your cart is empty</h2><p>Choose something fresh from the menu to get started.</p><a class="btn btn-primary" href="../index.html">Browse the menu</a></div>`;
  }

  cartList.addEventListener("click", (e) => {
    const cart = getCart();
    const qtyButton = e.target.closest("[data-delta]");
    const removeButton = e.target.closest("[data-remove]");
    if (qtyButton) {
      const item = cart.find((i) => i.id === Number(qtyButton.dataset.id));
      if (item) {
        item.qty += Number(qtyButton.dataset.delta);
        if (!trayStorage.set("trayup-cart", cart.filter((i) => i.qty > 0))) {
          trayNotify("Could not save cart changes.");
        }
        renderCart();
      }
    }
    if (removeButton) {
      if (trayStorage.set("trayup-cart", cart.filter((i) => i.id !== Number(removeButton.dataset.remove)))) {
        trayNotify("Item removed");
      } else {
        trayNotify("Could not save cart changes.");
      }
      renderCart();
    }
  });

  document.getElementById("clear-cart").addEventListener("click", () => {
    trayStorage.remove("trayup-cart");
    trayNotify("Cart cleared");
    renderCart();
  });

  // Order now or pre-order: check the canteen's live times first, then go to checkout in that mode.
  const orderChoiceMessage = document.getElementById("order-choice-message");
  const orderChoiceButtons = Array.from(document.querySelectorAll("#preorder-cart, #order-now-cart"));

  function showOrderChoiceMessage(message) {
    orderChoiceMessage.textContent = message;
    orderChoiceMessage.hidden = !message;
    if (message) trayNotify(message);
  }

  async function chooseOrderMode(mode) {
    if (!getCart().length) {
      showOrderChoiceMessage("Your cart is empty.");
      return;
    }
    orderChoiceButtons.forEach((button) => { button.disabled = true; });
    showOrderChoiceMessage("");
    try {
      const result = await trayPickup.checkOrderType(mode);
      if (!result.ok) {
        showOrderChoiceMessage(result.message);
        return;
      }
      window.location.href = `./checkout.html?mode=${encodeURIComponent(mode)}`;
    } finally {
      orderChoiceButtons.forEach((button) => { button.disabled = false; });
    }
  }

  document.getElementById("order-now-cart").addEventListener("click", () => chooseOrderMode(trayPickup.ORDER_NOW));
  document.getElementById("preorder-cart").addEventListener("click", () => chooseOrderMode(trayPickup.PREORDER));

  renderCart();
})();
