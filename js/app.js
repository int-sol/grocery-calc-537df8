(function () {
  const { MEALS, INGREDIENTS, LIMITS, SLOTS } = GroceryData;
  const { mealKcal, ready, buildPlan, formatCal, periodName, SLOT_LABEL } = GroceryCalc;
  const KEY = "sj-groceries-v1";

  const SUGGESTED = {
    calories: 1650,
    days: 7,
    breakfast: ["oatmeal"],
    snack: ["veggie-sticks"],
    lunch: ["lentil-feta", "chickpea-cucumber", "chicken-avocado"],
    dinner: ["salmon-plate", "chicken-mash", "beef-hash"],
    checked: [],
  };

  const state = loadState();
  let view = "plan";
  let toastTimer = 0;

  function cloneSuggested() {
    return {
      calories: SUGGESTED.calories,
      days: SUGGESTED.days,
      breakfast: SUGGESTED.breakfast.slice(),
      snack: SUGGESTED.snack.slice(),
      lunch: SUGGESTED.lunch.slice(),
      dinner: SUGGESTED.dinner.slice(),
      checked: [],
    };
  }

  function loadState() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY) || "null");
    } catch (err) {
      saved = null;
    }
    if (!saved || typeof saved !== "object") return cloneSuggested();
    const next = {
      calories: clampCal(saved.calories),
      days: [1, 7, 14, 30].includes(saved.days) ? saved.days : 7,
      breakfast: [],
      snack: [],
      lunch: [],
      dinner: [],
      checked: [],
    };
    SLOTS.forEach((slot) => {
      const ids = Array.isArray(saved[slot]) ? saved[slot] : [];
      ids.forEach((id) => {
        const meal = MEALS.find((item) => item.id === id && item.slot === slot);
        if (meal && !next[slot].includes(id) && next[slot].length < LIMITS[slot]) next[slot].push(id);
      });
    });
    if (Array.isArray(saved.checked)) {
      next.checked = saved.checked.filter((id) => INGREDIENTS[id]);
    }
    return next;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (err) {
      /* private mode or a full disk — the list still works this visit */
    }
  }

  function clampCal(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return 1650;
    return Math.min(4000, Math.max(1000, n));
  }

  function toast(message) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  function renderMeals() {
    SLOTS.forEach((slot) => {
      const grid = document.getElementById("grid-" + slot);
      const meals = MEALS.filter((meal) => meal.slot === slot);
      meals.forEach((meal, index) => {
        grid.append(cardFor(meal, slot === "breakfast" && index < 2));
      });
    });
  }

  function cardFor(meal, eager) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card";
    btn.dataset.id = meal.id;
    btn.dataset.slot = meal.slot;
    btn.dataset.name = meal.name;
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", meal.name + ", about " + formatCal(Math.round(mealKcal(meal))) + " kcal");

    const wrap = document.createElement("span");
    wrap.className = "photo-wrap";
    const img = document.createElement("img");
    img.src = "images/" + meal.image;
    img.alt = "";
    img.decoding = "async";
    img.loading = eager ? "eager" : "lazy";
    if (eager) img.setAttribute("fetchpriority", "high");
    img.addEventListener("error", () => img.classList.add("broken"));
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.hidden = true;
    wrap.append(img, badge);

    const name = document.createElement("span");
    name.className = "name";
    name.textContent = meal.name;
    const kcal = document.createElement("span");
    kcal.className = "kcal";
    kcal.textContent = formatCal(Math.round(mealKcal(meal))) + " kcal";

    btn.append(wrap, name, kcal);
    btn.addEventListener("click", () => toggle(meal));
    return btn;
  }

  function toggle(meal) {
    const list = state[meal.slot];
    const index = list.indexOf(meal.id);
    if (index >= 0) {
      list.splice(index, 1);
    } else if (list.length >= LIMITS[meal.slot]) {
      toast(meal.slot === "breakfast" || meal.slot === "snack"
        ? "Two is the daily max. Unselect one to swap."
        : "Six is the most that still rotates cleanly. Unselect one to swap.");
      return;
    } else {
      list.push(meal.id);
    }
    syncCards();
    updateNotes();
    onPlanChange();
  }

  function syncCards() {
    document.querySelectorAll(".card").forEach((btn) => {
      const slot = btn.dataset.slot;
      const index = state[slot].indexOf(btn.dataset.id);
      const on = index >= 0;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      const badge = btn.querySelector(".badge");
      badge.classList.remove("check");
      if (!on) {
        badge.hidden = true;
        badge.textContent = "";
        return;
      }
      badge.hidden = false;
      if (slot === "lunch" || slot === "dinner") {
        badge.textContent = String(index + 1);
      } else {
        badge.textContent = "";
        badge.classList.add("check");
      }
    });
  }

  function updateNotes() {
    SLOTS.forEach((slot) => {
      const count = state[slot].length;
      document.getElementById("count-" + slot).textContent = count + " of " + LIMITS[slot];
      document.getElementById("note-" + slot).textContent = noteFor(slot, count);
    });
  }

  function noteFor(slot, count) {
    if (slot === "breakfast") {
      return count === 2
        ? "Both are eaten every morning. Portions resize so the day still hits your calories."
        : "Eaten every day. Pick 1 or 2.";
    }
    if (slot === "snack") {
      return count === 2
        ? "Both are eaten every day."
        : "Eaten every day. Pick 1 or 2.";
    }
    if (count === 0) return "Pick 1 to 6. Three is a comfortable rotation.";
    if (count === 1) return "This one repeats every day. Add another if you want variety.";
    if (slot === "dinner" && state.lunch.length > 1) {
      return "The numbers are the order. Dinner starts at 2, so the pairing changes each day.";
    }
    return "The numbers are the order they rotate.";
  }

  function updatePreview() {
    const el = document.getElementById("preview");
    if (!ready(state)) {
      const missing = SLOTS.find((slot) => state[slot].length === 0);
      const label = SLOT_LABEL[missing].toLowerCase();
      el.textContent = "Add a " + label + " to see how a day adds up. Breakfast and snacks repeat daily. Lunches and dinners take turns.";
      return;
    }
    const plan = buildPlan(state);
    let text = plan.scaleSentence + " Each day adds up to " + formatCal(state.calories) + " kcal.";
    if (plan.stretchWarning) text += " " + plan.stretchWarning;
    el.textContent = text;
  }

  function syncControls() {
    document.querySelectorAll(".cal-input").forEach((input) => {
      if (document.activeElement !== input) input.value = String(state.calories);
    });
    document.querySelectorAll(".period").forEach((btn) => {
      const on = Number(btn.dataset.days) === state.days;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

function renderBar() {
    const bar = document.getElementById("bar");
    bar.replaceChildren();
    if (view === "list") {
      const actions = document.createElement("div");
      actions.className = "bar-actions" + (navigator.share ? "" : " one");
      actions.append(actionButton("copy", "Copy list", "primary"));
      if (navigator.share) actions.append(actionButton("share", "Share", "ghost"));
      bar.append(actions);
      return;
    }
    const missing = SLOTS.find((slot) => state[slot].length === 0);
    const label = missing ? "Add a " + SLOT_LABEL[missing].toLowerCase() : "Build shopping list";
    const build = actionButton("build", label, "primary");
    build.disabled = !ready(state);
    bar.append(build);
  }

  function actionButton(id, label, cls) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = id;
    btn.className = cls;
    btn.textContent = label;
    return btn;
  }

  function onPlanChange() {
    save();
    syncControls();
    updatePreview();
    if (view === "list") renderList({ keepScroll: true });
    renderBar();
  }

  function setView(next, opts) {
    view = next;
    document.getElementById("view-plan").hidden = next !== "plan";
    document.getElementById("view-list").hidden = next !== "list";
    if (next === "list") renderList(opts || {});
    renderBar();
    if (opts && opts.scrollTop) window.scrollTo(0, 0);
  }

  function openList() {
    if (!ready(state)) {
      toast("Add one meal in each group first.");
      return;
    }
    if (location.hash !== "#list") history.pushState({ view: "list" }, "", "#list");
    setView("list", { scrollTop: true });
  }

  function renderList(opts) {
    const keep = opts && opts.keepScroll ? window.scrollY : 0;
    const plan = buildPlan(state);
    const root = document.getElementById("list-root");
    root.replaceChildren();
    if (!plan) {
      root.append(paragraph("Add one meal in each group, then build the list again."));
      return;
    }

    const summary = document.createElement("section");
    summary.className = "summary";
    const title = document.createElement("h2");
    title.className = "serif";
    title.textContent = periodName(plan.dayCount);
    const lead = document.createElement("p");
    lead.textContent = formatCal(plan.calories) + " kcal each day. " + plan.items.length + " things to buy.";
    const scale = document.createElement("p");
    scale.textContent = plan.scaleSentence + " Each day still adds up to " + formatCal(plan.calories) + " kcal.";
    summary.append(title, lead, scale);
    root.append(summary);

    if (plan.stretchWarning) {
      const warn = document.createElement("p");
      warn.className = "warn";
      warn.textContent = plan.stretchWarning;
      root.append(warn);
    }

    const intro = document.createElement("p");
    intro.className = "foot";
    intro.textContent = "Tick items as you shop. The Korean name is under each line.";
    root.append(intro);

    plan.byCategory.forEach((group) => {
      const section = document.createElement("section");
      section.className = "group";
      const heading = document.createElement("h3");
      heading.textContent = group.label;
      section.append(heading);
      group.items.forEach((item) => section.append(itemRow(item)));
      root.append(section);
    });

    if (state.checked.length) {
      const clearTicks = document.createElement("button");
      clearTicks.type = "button";
      clearTicks.className = "text-btn";
      clearTicks.textContent = "Clear ticks";
      clearTicks.addEventListener("click", () => {
        state.checked = [];
        save();
        renderList({ keepScroll: true });
      });
      const wrap = document.createElement("div");
      wrap.className = "row-actions";
      wrap.style.padding = "0 16px";
      wrap.append(clearTicks);
      root.append(wrap);
    }

    const daysWrap = document.createElement("section");
    daysWrap.className = "days";
    const daysTitle = document.createElement("h2");
    daysTitle.className = "serif";
    daysTitle.textContent = "Day by day";
    daysWrap.append(daysTitle);
    const groups = weekGroups(plan.days);
    groups.forEach((group) => {
      if (groups.length === 1) {
        group.days.forEach((day) => daysWrap.append(dayCard(day, plan.calories)));
        return;
      }
      const details = document.createElement("details");
      details.className = "week";
      details.open = group.open;
      const sum = document.createElement("summary");
      sum.textContent = group.title;
      details.append(sum);
      group.days.forEach((day) => details.append(dayCard(day, plan.calories)));
      daysWrap.append(details);
    });
    root.append(daysWrap);

    const how = document.createElement("details");
    how.className = "how";
    const howSum = document.createElement("summary");
    howSum.textContent = "How the list is counted";
    const howP = document.createElement("p");
    howP.textContent = "Breakfast and snacks are eaten every day. Two picks means both, every day. Lunches and dinners take turns in the order you tapped them. With more than one lunch and one dinner, dinner starts on your second dinner so the same pair does not repeat. Each day is resized so those meals add up to your calorie target. A month is 30 days. Meat and fish are raw weight. Rice, oats, pasta, and lentils are dry. Tuna and chickpeas are drained. Pack notes round up to what Coupang, Homeplus, and market counters actually sell.";
    how.append(howSum, howP);
    root.append(how);

    const plain = document.createElement("details");
    plain.className = "plain";
    const plainSum = document.createElement("summary");
    plainSum.textContent = "Plain text version";
    const pre = document.createElement("pre");
    pre.id = "plain";
    pre.textContent = plan.text;
    plain.append(plainSum, pre);
    root.append(plain);

    if (keep) window.scrollTo(0, keep);
  }

  function paragraph(text) {
    const p = document.createElement("p");
    p.className = "foot";
    p.textContent = text;
    return p;
  }

  function itemRow(item) {
    const label = document.createElement("label");
    label.className = "item";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "tick";
    input.checked = state.checked.includes(item.id);
    input.setAttribute("aria-label", "Got " + item.name);
    input.addEventListener("change", () => {
      if (input.checked) {
        if (!state.checked.includes(item.id)) state.checked.push(item.id);
      } else {
        state.checked = state.checked.filter((id) => id !== item.id);
      }
      save();
    });
    const box = document.createElement("span");
    box.className = "box";
    box.setAttribute("aria-hidden", "true");
    const body = document.createElement("span");
    body.className = "item-body";
    const top = document.createElement("span");
    top.className = "item-top";
    const name = document.createElement("span");
    name.className = "item-name";
    name.append(document.createTextNode(item.name));
    const ko = document.createElement("span");
    ko.className = "ko";
    ko.textContent = item.ko;
    name.append(ko);
    const amt = document.createElement("span");
    amt.className = "item-amt";
    amt.textContent = item.qtyLabel;
    top.append(name, amt);
    body.append(top);
    const hintText = [item.buy, item.hint].filter(Boolean).join(" · ");
    if (hintText) {
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = hintText;
      body.append(hint);
    }
    label.append(input, box, body);
    return label;
  }

  function weekGroups(days) {
    if (days.length <= 7) {
      return [{ title: "Days", days, open: true }];
    }
    const groups = [];
    for (let i = 0; i < days.length; i += 7) {
      const slice = days.slice(i, i + 7);
      groups.push({
        title: "Days " + (i + 1) + "–" + (i + slice.length),
        days: slice,
        open: i === 0,
      });
    }
    return groups;
  }

  function dayCard(day, calories) {
    const card = document.createElement("article");
    card.className = "day";
    const top = document.createElement("div");
    top.className = "day-top";
    const h = document.createElement("h3");
    h.textContent = "Day " + (day.index + 1);
    const total = document.createElement("span");
    total.className = "day-total";
    const shownSum = day.meals.reduce((sum, meal) => sum + meal.shown, 0);
    total.textContent = formatCal(shownSum) + " kcal";
    top.append(h, total);
    card.append(top);
    day.meals.forEach((meal) => {
      const row = document.createElement("div");
      row.className = "meal-row";
      const slot = document.createElement("span");
      slot.className = "slot-label";
      slot.textContent = SLOT_LABEL[meal.slot];
      const name = document.createElement("span");
      name.textContent = meal.name;
      const kcal = document.createElement("span");
      kcal.className = "meal-kcal";
      kcal.textContent = formatCal(meal.shown);
      row.append(slot, name, kcal);
      card.append(row);
    });
    if (shownSum !== Math.round(calories)) total.textContent = formatCal(calories) + " kcal";
    return card;
  }

  async function copyList() {
    const plan = buildPlan(state);
    if (!plan) return;
    const text = plan.text;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        toast("Copied. Paste it into Notes or a message.");
        return;
      }
    } catch (err) {
      /* fall through to the manual copy */
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (err) {
      ok = false;
    }
    area.remove();
    toast(ok ? "Copied. Paste it into Notes or a message." : "Open Plain text version and hold to copy.");
  }

  async function shareList() {
    const plan = buildPlan(state);
    if (!plan) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Sung Jae's groceries", text: plan.text });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    await copyList();
  }

  function applySearch() {
    const query = document.getElementById("search").value.trim().toLowerCase();
    SLOTS.forEach((slot) => {
      let shown = 0;
      document.querySelectorAll("#grid-" + slot + " .card").forEach((card) => {
        const hit = !query || card.dataset.name.toLowerCase().includes(query);
        card.hidden = !hit;
        if (hit) shown += 1;
      });
      document.getElementById("sec-" + slot).hidden = shown === 0;
    });
  }

  function applySuggested() {
    state.breakfast = SUGGESTED.breakfast.slice();
    state.snack = SUGGESTED.snack.slice();
    state.lunch = SUGGESTED.lunch.slice();
    state.dinner = SUGGESTED.dinner.slice();
    state.checked = [];
    document.getElementById("search").value = "";
    applySearch();
    syncCards();
    updateNotes();
    onPlanChange();
    toast("Suggested meals are in. Tap any photo to change them.");
  }

  function clearPicks() {
    SLOTS.forEach((slot) => {
      state[slot] = [];
    });
    state.checked = [];
    syncCards();
    updateNotes();
    onPlanChange();
  }

  document.querySelectorAll(".bump").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.calories = clampCal(state.calories + Number(btn.dataset.delta));
      syncControls();
      onPlanChange();
    });
  });

  document.querySelectorAll(".cal-input").forEach((input) => {
    input.addEventListener("input", () => {
      const n = Number(input.value);
      if (!Number.isFinite(n) || n < 1000 || n > 4000) return;
      state.calories = Math.round(n);
      onPlanChange();
    });
    input.addEventListener("blur", () => {
      state.calories = clampCal(input.value);
      syncControls();
      onPlanChange();
    });
  });

  document.querySelectorAll(".period").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.days = Number(btn.dataset.days);
      onPlanChange();
    });
  });

  document.getElementById("suggest").addEventListener("click", applySuggested);
  document.getElementById("clear").addEventListener("click", clearPicks);
  document.getElementById("search").addEventListener("input", applySearch);
  document.getElementById("back").addEventListener("click", () => {
    if (location.hash === "#list") history.back();
    else setView("plan");
  });

  document.getElementById("bar").addEventListener("click", (event) => {
    const btn = event.target.closest("button");
    if (!btn) return;
    if (btn.id === "build") openList();
    if (btn.id === "copy") copyList();
    if (btn.id === "share") shareList();
  });

  window.addEventListener("popstate", () => {
    const wantList = location.hash === "#list" && ready(state);
    setView(wantList ? "list" : "plan");
  });

  renderMeals();
  syncCards();
  updateNotes();
  syncControls();
  updatePreview();
  save();

  if (location.hash === "#list" && ready(state)) setView("list", { scrollTop: true });
  else setView("plan");
})();
