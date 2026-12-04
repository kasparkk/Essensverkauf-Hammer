(function () {
  "use strict";

  const STORAGE_KEY = "essensverkauf.items.v1";
  const ORDER_KEY = "essensverkauf.order.v1";

  const itemListEl = document.getElementById("item-list");
  const itemTemplate = document.getElementById("item-template");
  const addItemForm = document.getElementById("add-item-form");
  const nameInput = document.getElementById("item-name");
  const priceInput = document.getElementById("item-price");
  const resetBtn = document.getElementById("reset-btn");
  const exportBtn = document.getElementById("export-btn");
  const totalCountEl = document.getElementById("total-count");
  const totalRevenueEl = document.getElementById("total-revenue");
  const orderBarEl = document.getElementById("order-bar");
  const orderLinesEl = document.getElementById("order-lines");
  const orderTotalEl = document.getElementById("order-total");
  const orderPayBtn = document.getElementById("order-pay");
  const orderClearBtn = document.getElementById("order-clear");
  const payDialog = document.getElementById("pay-dialog");
  const payDueEl = document.getElementById("pay-due");
  const payQuickEl = document.getElementById("pay-quick");
  const payGivenInput = document.getElementById("pay-given");
  const payChangeEl = document.getElementById("pay-change");

  /** @type {{id: string, name: string, price: number, count: number}[]} */
  let items = loadItems();

  /**
   * Was der aktuelle Kunde bisher bekommen hat: Artikel-ID → Stückzahl.
   * Wird mitgespeichert, damit ein Neuladen mitten im Kassieren nichts verliert.
   * @type {Record<string, number>}
   */
  let order = loadOrder();

  function loadOrder() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ORDER_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveOrder() {
    localStorage.setItem(ORDER_KEY, JSON.stringify(order));
  }

  function loadItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultItems();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return defaultItems();
      return parsed;
    } catch {
      return defaultItems();
    }
  }

  function defaultItems() {
    return [
      { id: cryptoId(), name: "Bratwurst", price: 2.5, count: 0 },
      { id: cryptoId(), name: "Kuchen", price: 1.5, count: 0 },
      { id: cryptoId(), name: "Getränk", price: 1.0, count: 0 },
    ];
  }

  function cryptoId() {
    return Math.random().toString(36).slice(2, 10);
  }

  function saveItems() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  function formatNumber(value) {
    return value.toLocaleString("de-DE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatEuro(value) {
    return formatNumber(value) + " €";
  }

  /**
   * Liest einen Preis so, wie er hierzulande eingetippt wird: "2,50" ebenso
   * wie "2.50". Gibt null zurück, wenn die Eingabe kein gültiger Preis ist.
   */
  function parsePrice(text) {
    const normalized = String(text).replace(/\s/g, "").replace(",", ".");
    if (!normalized) return null;
    const value = Number(normalized);
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100) / 100;
  }

  function fillRow(node, item) {
    node.dataset.id = item.id;
    node.querySelector(".item-name").textContent = item.name;
    node.querySelector(".item-price").textContent = formatEuro(item.price) + " / Stück";
    node.querySelector(".tally-count").textContent = String(item.count);
    const subtotal = item.price * item.count;
    node.querySelector(".item-subtotal").textContent =
      item.count > 0 ? `${item.count} × = ${formatEuro(subtotal)}` : "";
  }

  function updateTotals() {
    let totalCount = 0;
    let totalRevenue = 0;
    for (const item of items) {
      totalCount += item.count;
      totalRevenue += item.price * item.count;
    }
    totalCountEl.textContent = String(totalCount);
    totalRevenueEl.textContent = formatEuro(totalRevenue);
    updateOrderBar();
  }

  /** Bestellpositionen mit aktuellem Preis; entfernte Artikel fallen heraus. */
  function orderLines() {
    const lines = [];
    for (const item of items) {
      const quantity = order[item.id] || 0;
      if (quantity > 0) lines.push({ item, quantity });
    }
    return lines;
  }

  function orderTotal() {
    return orderLines().reduce((sum, l) => sum + l.item.price * l.quantity, 0);
  }

  function updateOrderBar() {
    const lines = orderLines();
    orderBarEl.hidden = lines.length === 0;
    document.body.classList.toggle("has-order", lines.length > 0);
    orderLinesEl.textContent = lines.map((l) => `${l.quantity}× ${l.item.name}`).join(", ");
    orderTotalEl.textContent = formatEuro(orderTotal());
  }

  function clearOrder() {
    order = {};
    saveOrder();
    updateOrderBar();
  }

  /**
   * Typische Beträge, die ein Kunde hinlegt: passend, aufgerundet auf den
   * nächsten Euro, auf 5 und 10 €, sowie die gängigen Scheine darüber.
   */
  function suggestedPayments(due) {
    const cents = Math.round(due * 100);
    const candidates = [
      cents,
      Math.ceil(cents / 100) * 100,
      Math.ceil(cents / 500) * 500,
      Math.ceil(cents / 1000) * 1000,
      2000,
      5000,
    ];
    const unique = [...new Set(candidates.filter((c) => c >= cents && c > 0))];
    return unique.sort((a, b) => a - b).slice(0, 5).map((c) => c / 100);
  }

  function showChange(given) {
    const due = orderTotal();
    if (given === null) {
      payChangeEl.textContent = "";
      payChangeEl.className = "pay-change";
      return;
    }
    const changeCents = Math.round(given * 100) - Math.round(due * 100);
    if (changeCents < 0) {
      payChangeEl.innerHTML = `Es fehlen noch <strong>${formatEuro(-changeCents / 100)}</strong>`;
      payChangeEl.className = "pay-change pay-change--short";
    } else {
      payChangeEl.innerHTML = `Rückgeld <strong>${formatEuro(changeCents / 100)}</strong>`;
      payChangeEl.className = "pay-change pay-change--ok";
    }
  }

  function openPayDialog() {
    const due = orderTotal();
    payDueEl.textContent = formatEuro(due);
    payGivenInput.value = "";
    showChange(null);
    payQuickEl.innerHTML = "";
    for (const amount of suggestedPayments(due)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pay-quick-btn";
      btn.textContent = Math.round(amount * 100) === Math.round(due * 100)
          ? "Passend"
          : Number.isInteger(amount)
            ? `${amount} €`
            : formatEuro(amount);
      btn.addEventListener("click", () => {
        payGivenInput.value = formatNumber(amount);
        for (const b of payQuickEl.children) b.classList.toggle("is-selected", b === btn);
        showChange(amount);
      });
      payQuickEl.appendChild(btn);
    }
    payDialog.showModal();
  }

  /**
   * Ersetzt Bezeichnung oder Preis an Ort und Stelle durch ein Eingabefeld.
   * Der Zählerstand bleibt dabei unberührt.
   */
  function beginEdit(node, item, field) {
    const isPrice = field === "price";
    const target = node.querySelector(isPrice ? ".item-price" : ".item-name");
    if (target.hidden) return;

    const input = document.createElement("input");
    input.type = "text";
    input.className = "field-editor" + (isPrice ? " field-editor--price" : "");
    if (isPrice) {
      input.value = formatNumber(item.price);
      input.inputMode = "decimal";
      input.setAttribute("aria-label", "Preis in Euro bearbeiten");
    } else {
      input.value = item.name;
      input.maxLength = 40;
      input.setAttribute("aria-label", "Bezeichnung bearbeiten");
    }

    target.hidden = true;
    target.insertAdjacentElement("afterend", input);
    input.focus();
    input.select();

    let closed = false;
    const finish = (save) => {
      if (closed) return;
      closed = true;
      if (save) {
        if (isPrice) {
          const price = parsePrice(input.value);
          if (price !== null) item.price = price;
        } else {
          const name = input.value.trim();
          if (name) item.name = name;
        }
        saveItems();
      }
      input.remove();
      target.hidden = false;
      fillRow(node, item);
      updateTotals();
    };

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
  }

  function render() {
    itemListEl.innerHTML = "";

    for (const item of items) {
      const node = itemTemplate.content.firstElementChild.cloneNode(true);
      fillRow(node, item);

      node.querySelector(".plus").addEventListener("click", () => changeCount(item.id, 1));
      node.querySelector(".minus").addEventListener("click", () => changeCount(item.id, -1));
      node.querySelector(".remove-item").addEventListener("click", () => removeItem(item.id));

      for (const field of ["name", "price"]) {
        const el = node.querySelector(field === "price" ? ".item-price" : ".item-name");
        el.classList.add("editable");
        el.tabIndex = 0;
        el.setAttribute("role", "button");
        el.title = field === "price" ? "Preis bearbeiten" : "Bezeichnung bearbeiten";
        el.addEventListener("click", () => beginEdit(node, item, field));
        el.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            beginEdit(node, item, field);
          }
        });
      }

      itemListEl.appendChild(node);
    }

    updateTotals();
  }

  function changeCount(id, delta) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    if (delta < 0 && item.count === 0) return;
    item.count = Math.max(0, item.count + delta);
    // Die laufende Bestellung zählt mit; ein Korrektur-Minus nimmt dort nur
    // etwas weg, wenn der Artikel auch in der Bestellung steht.
    order[id] = Math.max(0, (order[id] || 0) + delta);
    if (order[id] === 0) delete order[id];
    if (delta > 0 && navigator.vibrate) navigator.vibrate(12);
    saveItems();
    saveOrder();
    const node = itemListEl.querySelector(`[data-id="${item.id}"]`);
    if (node) fillRow(node, item);
    updateTotals();
  }

  function removeItem(id) {
    if (!confirm("Diesen Artikel wirklich entfernen?")) return;
    items = items.filter((i) => i.id !== id);
    delete order[id];
    saveItems();
    saveOrder();
    render();
  }

  addItemForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    const price = parsePrice(priceInput.value);
    if (!name || price === null) return;

    items.push({ id: cryptoId(), name, price, count: 0 });
    saveItems();
    render();

    addItemForm.reset();
    nameInput.focus();
  });

  /**
   * Abrechnung im Format, das deutsches Excel ohne Nachfragen öffnet:
   * Semikolon als Trenner, Dezimalkomma, UTF-8 mit BOM für die Umlaute.
   */
  function buildCsv() {
    const cell = (text) => `"${String(text).replace(/"/g, '""')}"`;
    const rows = [["Artikel", "Preis (€)", "Anzahl", "Summe (€)"]];
    let totalCount = 0;
    let totalRevenue = 0;
    for (const item of items) {
      totalCount += item.count;
      totalRevenue += item.price * item.count;
      rows.push([item.name, formatNumber(item.price), item.count, formatNumber(item.price * item.count)]);
    }
    rows.push(["Gesamt", "", totalCount, formatNumber(totalRevenue)]);
    return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
  }

  async function exportCsv() {
    // Lokales Datum (nicht UTC), sonst steht abends nach 23 Uhr der Folgetag im Namen.
    const date = new Date().toLocaleDateString("sv-SE");
    const fileName = `essensverkauf-${date}.csv`;
    const file = new File([buildCsv()], fileName, { type: "text/csv;charset=utf-8" });

    // Auf dem Handy direkt ins Teilen-Menü (Mail, Messenger, Dateien).
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Essensverkauf " + date });
        return;
      } catch (error) {
        if (error.name === "AbortError") return;
        // Teilen ging schief: unten normal herunterladen.
      }
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  exportBtn.addEventListener("click", () => {
    exportCsv().catch((error) => alert("Export fehlgeschlagen: " + error.message));
  });

  resetBtn.addEventListener("click", () => {
    if (!confirm("Alle Zähler auf 0 setzen? Die Artikel bleiben erhalten.")) return;
    for (const item of items) item.count = 0;
    order = {};
    saveItems();
    saveOrder();
    render();
  });

  orderPayBtn.addEventListener("click", openPayDialog);
  orderClearBtn.addEventListener("click", clearOrder);

  payGivenInput.addEventListener("input", () => {
    for (const b of payQuickEl.children) b.classList.remove("is-selected");
    showChange(parsePrice(payGivenInput.value));
  });

  // Enter würde den Dialog über den ersten Button („Zurück") schließen;
  // hier soll es nur die Tastatur einklappen, damit das Rückgeld sichtbar wird.
  payGivenInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      payGivenInput.blur();
    }
  });

  payDialog.addEventListener("close", () => {
    if (payDialog.returnValue === "done") clearOrder();
  });

  /**
   * Offline-Betrieb: Service Worker registrieren und eine neue Version erst
   * nach Zustimmung aktivieren – nie mitten in einer Bestellung neu laden.
   */
  function setupOffline() {
    // Bittet den Browser, die Zählerstände nicht bei Speicherknappheit zu löschen.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    if (!("serviceWorker" in navigator) || location.protocol === "file:") return;

    const banner = document.getElementById("update-banner");
    const updateBtn = document.getElementById("update-btn");
    let waitingWorker = null;

    const offerUpdate = (worker) => {
      waitingWorker = worker;
      banner.hidden = false;
    };

    updateBtn.addEventListener("click", () => {
      if (waitingWorker) waitingWorker.postMessage("skip-waiting");
    });

    // Nur neu laden, wenn ein Update aktiv wurde, nicht beim allerersten Start.
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });

    navigator.serviceWorker
      .register("sw.js")
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) offerUpdate(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) offerUpdate(worker);
          });
        });
      })
      .catch((error) => console.warn("Offline-Modus nicht verfügbar:", error));
  }

  render();
  setupOffline();
})();
