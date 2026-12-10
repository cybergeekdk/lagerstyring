// Lille lim mellem htmx og siden: dialog, beskeder og markering af varer.
(function () {
  const modal = () => document.getElementById("modal");

  // Når htmx har lagt indhold i dialogen, åbnes den
  document.body.addEventListener("htmx:afterSwap", (e) => {
    if (e.detail.target.id === "modal-indhold" && !modal().open) modal().showModal();
  });
  document.body.addEventListener("lukModal", () => modal().open && modal().close());
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-luk]")) modal().close();
    // Klik udenfor dialogen lukker den
    if (e.target === modal()) modal().close();
  });

  // Beskeder ("toast") fra serverens HX-Trigger
  document.body.addEventListener("besked", (e) => visBesked(e.detail.value));
  window.visBesked = function (tekst) {
    const el = document.createElement("div");
    el.className = "besked";
    el.innerHTML = '<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
    el.append(tekst);
    document.getElementById("beskeder").append(el);
    setTimeout(() => el.classList.add("ud"), 3200);
    setTimeout(() => el.remove(), 3600);
  };

  // Global søgning: Esc rydder, "/" fokuserer
  document.addEventListener("keydown", (e) => {
    const felt = document.getElementById("global-soeg");
    if (!felt) return;
    if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      e.preventDefault();
      felt.focus();
    }
    if (e.key === "Escape" && document.activeElement === felt) {
      felt.value = "";
      document.getElementById("soeg-resultater").innerHTML = "";
      felt.blur();
    }
  });
  document.addEventListener("click", (e) => {
    const r = document.getElementById("soeg-resultater");
    if (r && !e.target.closest(".soeg")) r.innerHTML = "";
  });

  // Markering af varer til QR-etiketter
  function opdaterValg() {
    const bar = document.getElementById("valgbar");
    if (!bar) return;
    const valgt = document.querySelectorAll("input.vaelg-vare:checked").length;
    bar.classList.toggle("skjult", valgt === 0);
    bar.querySelector("[data-antal]").textContent = valgt;
  }
  document.addEventListener("change", (e) => {
    if (e.target.id === "vaelg-alle") {
      document.querySelectorAll("input.vaelg-vare").forEach((c) => (c.checked = e.target.checked));
    }
    if (e.target.matches(".vaelg, .vaelg-vare")) opdaterValg();
  });
  document.body.addEventListener("htmx:afterSettle", opdaterValg);
  window.fravaelgAlle = function () {
    document.querySelectorAll("input.vaelg-vare, #vaelg-alle").forEach((c) => (c.checked = false));
    opdaterValg();
  };
})();

// RMA-sag: tilføj og fjern varelinjer (Django formset)
(function () {
  document.addEventListener("click", (e) => {
    const form = e.target.closest(".rma-form");
    if (!form) return;
    if (e.target.closest("[data-tilfoej-linje]")) {
      const total = form.querySelector('input[name$="-TOTAL_FORMS"]');
      const n = Number(total.value);
      const html = document.getElementById("rma-linje-skabelon").innerHTML.replace(/__prefix__/g, n);
      document.getElementById("rma-linjer").insertAdjacentHTML("beforeend", html);
      total.value = n + 1;
      const rækker = form.querySelectorAll("tr.rma-linje");
      rækker[rækker.length - 1].querySelector('input[name$="-produkt"]').focus();
    }
    const fjern = e.target.closest("[data-fjern-linje]");
    if (fjern) {
      const række = fjern.closest("tr");
      række.querySelector('input[name$="-DELETE"]').checked = true;
      række.hidden = true;
    }
  });
})();
