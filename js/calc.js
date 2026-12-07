/* Pure shopping math. No DOM. Loaded after data.js. */
(function () {
  const { CATEGORIES, INGREDIENTS, MEALS } = globalThis.GroceryData;
  const byId = Object.fromEntries(MEALS.map((meal) => [meal.id, meal]));

  function mealById(id) {
    const meal = byId[id];
    if (!meal) throw new Error("Unknown meal " + id);
    return meal;
  }

  function ingredientKcal(id, amount) {
    const ing = INGREDIENTS[id];
    if (!ing) throw new Error("Unknown ingredient " + id);
    return (amount * ing.kcal) / ing.per;
  }

  function mealKcal(meal) {
    return meal.ingredients.reduce((sum, part) => sum + ingredientKcal(part.id, part.amount), 0);
  }

  function ready(state) {
    return ["breakfast", "snack", "lunch", "dinner"].every((slot) => state[slot] && state[slot].length > 0);
  }

  function formatCal(n) {
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function trimNumber(n) {
    const rounded = Math.round(n * 100) / 100;
    return String(rounded);
  }

  function roundSmart(n) {
    if (n >= 20) return String(Math.round(n));
    const tenth = Math.round(n * 10) / 10;
    return Number.isInteger(tenth) ? String(tenth) : tenth.toFixed(1);
  }

  function formatPieces(n) {
    const tenth = Math.round(n * 10) / 10;
    return Number.isInteger(tenth) ? String(tenth) : tenth.toFixed(1);
  }

  function formatQty(amount, ing) {
    if (ing.unit === "pcs") {
      const singular = Math.abs(amount - 1) < 0.05;
      const word = singular ? ing.one : ing.many;
      return formatPieces(amount) + " " + word;
    }
    if (ing.unit === "g") {
      if (amount >= 1000) return trimNumber(amount / 1000) + " kg";
      return roundSmart(amount) + " g";
    }
    if (ing.unit === "ml") {
      if (amount >= 1000) return trimNumber(amount / 1000) + " L";
      return roundSmart(amount) + " ml";
    }
    return roundSmart(amount);
  }

  function pluralize(n, label) {
    if (n === 1 || /s$/i.test(label)) return label;
    return label + "s";
  }

  function bestPacks(amount, sizes) {
    const sorted = sizes.slice().sort((a, b) => b.g - a.g);
    const big = sorted[0];
    const small = sorted[1];
    if (!small) {
      const n = Math.max(1, Math.ceil(amount / big.g - 1e-9));
      const bought = n * big.g;
      return packPhrase([{ n, label: big.label }], amount, bought, bought - amount);
    }
    const maxBig = Math.ceil(amount / big.g - 1e-9);
    let best = null;
    for (let b = 0; b <= maxBig; b++) {
      const remain = amount - b * big.g;
      const s = remain <= 1e-6 ? 0 : Math.ceil(remain / small.g - 1e-9);
      const bought = b * big.g + s * small.g;
      const waste = bought - amount;
      const packs = b + s;
      if (!best || waste < best.waste - 0.5 || (Math.abs(waste - best.waste) < 0.5 && packs < best.packs)) {
        best = { b, s, waste, packs, bought };
      }
    }
    const parts = [];
    if (best.b) parts.push({ n: best.b, label: big.label });
    if (best.s) parts.push({ n: best.s, label: small.label });
    return packPhrase(parts, amount, best.bought, best.waste);
  }

  function packPhrase(parts, amount, bought, waste) {
    const only = parts.length === 1 && parts[0].n === 1;
    const leftover = waste == null ? parts[0].n * 1 : waste;
    const total = bought == null ? amount : bought;
    if (only && total > 0 && leftover > total * 0.45) {
      return "A " + parts[0].label + " covers it, with some left over.";
    }
    const text = parts.map((part) => part.n + " × " + pluralize(part.n, part.label)).join(" and ");
    return "Grab " + text + ".";
  }

  function hintFor(ing, amount) {
    const hint = ing.hint || {};
    let line = "";
    if (hint.type === "pieces") {
      const count = amount / hint.grams;
      const buy = Math.max(1, Math.ceil(count - 0.12));
      const word = buy === 1 ? hint.one : hint.many;
      if (buy === 1 && amount < hint.grams * 0.55) {
        line = "One " + hint.one + " is about " + hint.grams + " g, so you will have extra.";
      } else {
        line = "About " + buy + " " + word + ".";
      }
    } else if (hint.type === "eggs") {
      const need = Math.max(1, Math.ceil(amount - 1e-6));
      if (need <= 10) line = "A 10-egg carton (10구) covers it.";
      else if (need <= 15) line = "Buy a 15-egg carton (15구).";
      else if (need <= 30) line = "Buy a 30-egg carton (30구).";
      else line = "Buy " + Math.ceil(need / 30) + " × 30-egg cartons (30구).";
    } else if (hint.type === "packs") {
      line = bestPacks(amount, hint.sizes);
    } else if (hint.type === "bag") {
      const n = Math.max(1, Math.ceil(amount / hint.size - 1e-9));
      if (n === 1 && amount < hint.size * 0.45) line = "A " + hint.label + " covers it, with some left over.";
      else line = "About " + n + " × " + pluralize(n, hint.label) + ".";
    } else if (hint.type === "pantry") {
      const shown = formatQty(amount, ing);
      if (amount <= hint.bottle) {
        line = "You need " + shown + ". Buy a " + hint.bottleLabel + " only if you are out.";
      } else {
        line = "About " + Math.ceil(amount / hint.bottle - 1e-9) + " × " + hint.bottleLabel + ".";
      }
    } else if (hint.type === "cans") {
      const n = Math.max(1, Math.ceil(amount / hint.each - 1e-9));
      line = "About " + n + " × " + hint.label + ".";
    } else if (hint.type === "yogurt") {
      if (amount <= 300) {
        const cups = Math.max(1, Math.ceil(amount / 100 - 1e-9));
        line = "About " + cups + " × 100 g cups, or one 450 g tub if you will use the rest.";
      } else {
        const tubs = Math.max(1, Math.ceil(amount / 450 - 1e-9));
        line = "About " + tubs + " × 450 g tub" + (tubs > 1 ? "s" : "") + ".";
      }
    } else if (hint.type === "milk") {
      if (amount <= 200) line = "One 200 ml pack is enough.";
      else if (amount <= 1000) line = "One 1 L carton is enough.";
      else line = "About " + Math.ceil(amount / 1000 - 1e-9) + " × 1 L cartons.";
    } else if (hint.type === "rice") {
      if (amount <= 1000) line = "A 1 kg bag covers this. A 4 kg bag is the usual bigger size.";
      else if (amount <= 4000) line = "A 4 kg bag covers this, or a few 1 kg bags.";
      else line = "About " + Math.ceil(amount / 4000 - 1e-9) + " × 4 kg bags.";
    } else if (hint.type === "slices") {
      const slices = Math.max(1, Math.ceil(amount / hint.slice - 1e-9));
      const loaves = Math.max(1, Math.ceil(slices / hint.perLoaf - 1e-9));
      line = "About " + slices + " slices (" + hint.slice + " g each). A loaf is about " + hint.perLoaf + " slices, so " + loaves + (loaves > 1 ? " loaves." : " loaf.");
    } else if (hint.type === "meat") {
      const step = hint.step || 100;
      const ask = Math.max(step, Math.ceil((amount - 1e-6) / step) * step);
      const shown = ask >= 1000 ? trimNumber(ask / 1000) + " kg" : ask + " g";
      line = "Ask the meat counter for " + shown + ".";
    } else if (hint.type === "corn") {
      const bags = Math.max(1, Math.ceil(amount / 500 - 1e-9));
      const ears = Math.max(1, Math.ceil(amount / 120 - 1e-9));
      line = "About " + bags + " × 500 g frozen bag, or " + ears + (ears === 1 ? " ear" : " ears") + " of corn on the cob.";
    } else if (hint.type === "gim") {
      const packs = Math.max(1, Math.ceil(amount / 16 - 1e-9));
      line = packs === 1 ? "One pack of 16 sheets (도시락김) covers it." : "About " + packs + " packs of 16 sheets (도시락김).";
    } else if (hint.type === "dates") {
      const buy = Math.max(1, Math.ceil(amount - 1e-6));
      line = "Buy " + buy + (buy === 1 ? " date." : " dates.") + " A 200 g pack is about 10 dates.";
    } else if (hint.type === "loose") {
      if (ing.unit === "pcs") {
        const buy = Math.max(1, Math.ceil(amount - 1e-6));
        const word = buy === 1 ? ing.one : ing.many;
        line = "Buy " + buy + " " + word + ".";
      }
      if (hint.text) line = line ? line + " " + hint.text : hint.text;
    }
    if (ing.note) line = line ? line + " " + ing.note : ing.note;
    return line;
  }

  function percentFromScale(scale) {
    return Math.round((scale - 1) * 100);
  }

  function scaleSentence(min, max) {
    const low = percentFromScale(min);
    const high = percentFromScale(max);
    const phrase = (n) => {
      if (Math.abs(n) <= 2) return "almost the same as the photos";
      if (n > 0) return n + "% larger than the photos";
      return -n + "% smaller than the photos";
    };
    if (low === high) return "Portions are " + phrase(low) + ".";
    if (low > 2 && high > 2) return "Portions run about " + low + "% to " + high + "% larger than the photos.";
    if (low < -2 && high < -2) return "Portions run about " + -high + "% to " + -low + "% smaller than the photos.";
    return "Portions run from " + phrase(low) + " to " + phrase(high) + ".";
  }

  function stretchWarning(min, max) {
    if (min < 0.65 || max > 1.55) {
      return "The photos and the calorie target are far apart. Mixing lighter and heartier meals keeps portions familiar.";
    }
    return "";
  }

  function roundShown(meals, target) {
    const rows = meals.map((meal) => ({ ...meal, shown: Math.max(0, Math.round(meal.kcal)) }));
    let drift = Math.round(target) - rows.reduce((sum, row) => sum + row.shown, 0);
    const order = rows.slice().sort((a, b) => b.kcal - a.kcal);
    let guard = 0;
    while (drift !== 0 && order.length && guard < 50) {
      const row = order[guard % order.length];
      if (drift > 0) {
        row.shown += 1;
        drift -= 1;
      } else if (row.shown > 0) {
        row.shown -= 1;
        drift += 1;
      }
      guard += 1;
    }
    return rows;
  }

  function dayMeals(state, dayIndex) {
    const offset = state.lunch.length > 1 && state.dinner.length > 1 ? 1 : 0;
    const lunch = mealById(state.lunch[dayIndex % state.lunch.length]);
    const dinner = mealById(state.dinner[(dayIndex + offset) % state.dinner.length]);
    return [
      ...state.breakfast.map(mealById),
      ...state.snack.map(mealById),
      lunch,
      dinner,
    ];
  }

  function buildPlan(state) {
    if (!ready(state)) return null;
    const calories = state.calories;
    const dayCount = state.days;
    const totals = {};
    const days = [];
    let scaleMin = Infinity;
    let scaleMax = -Infinity;

    for (let d = 0; d < dayCount; d++) {
      const meals = dayMeals(state, d);
      const base = meals.reduce((sum, meal) => sum + mealKcal(meal), 0);
      const scale = calories / base;
      scaleMin = Math.min(scaleMin, scale);
      scaleMax = Math.max(scaleMax, scale);
      const scaled = meals.map((meal) => ({
        id: meal.id,
        name: meal.name,
        slot: meal.slot,
        kcal: mealKcal(meal) * scale,
      }));
      days.push({
        index: d,
        base,
        scale,
        meals: roundShown(scaled, calories),
      });
      meals.forEach((meal) => {
        meal.ingredients.forEach((part) => {
          totals[part.id] = (totals[part.id] || 0) + part.amount * scale;
        });
      });
    }

    const items = Object.entries(totals)
      .filter(([, amount]) => amount > 0.05)
      .map(([id, amount]) => {
        const ing = INGREDIENTS[id];
        return {
          id,
          name: ing.name,
          ko: ing.ko,
          category: ing.category,
          buy: ing.buy || "",
          amount,
          unit: ing.unit,
          qtyLabel: formatQty(amount, ing),
          hint: hintFor(ing, amount),
        };
      });

    const byCategory = CATEGORIES.map(([id, label]) => ({
      id,
      label,
      items: items
        .filter((item) => item.category === id)
        .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
    })).filter((group) => group.items.length);

    const plan = {
      calories,
      dayCount,
      days,
      items,
      byCategory,
      scaleMin,
      scaleMax,
      scaleSentence: scaleSentence(scaleMin, scaleMax),
      stretchWarning: stretchWarning(scaleMin, scaleMax),
    };
    plan.text = planToText(plan, state);
    return plan;
  }

  const SLOT_LABEL = {
    breakfast: "Breakfast",
    snack: "Snack",
    lunch: "Lunch",
    dinner: "Dinner",
  };

  function periodName(days) {
    if (days === 1) return "1 day";
    if (days === 7) return "1 week (7 days)";
    if (days === 14) return "2 weeks (14 days)";
    if (days === 30) return "1 month (30 days)";
    return days + " days";
  }

  function planToText(plan, state) {
    const lines = [];
    lines.push("Sung Jae's groceries");
    lines.push(periodName(plan.dayCount) + " · " + formatCal(plan.calories) + " kcal each day");
    lines.push("Seoul");
    lines.push("");
    lines.push(plan.scaleSentence + " Each day adds up to " + formatCal(plan.calories) + " kcal.");
    if (state.breakfast.length === 2) lines.push("Both breakfasts are eaten every day.");
    if (state.snack.length === 2) lines.push("Both snacks are eaten every day.");
    if (state.lunch.length > 1 && state.dinner.length > 1) {
      lines.push("Lunches rotate in the order you picked. Dinners start from the second pick.");
    }
    lines.push("Meat and fish are raw weight. Rice, oats, pasta, and lentils are dry. Tuna and chickpeas are drained.");
    lines.push("");
    lines.push("SHOPPING LIST");
    plan.byCategory.forEach((group) => {
      lines.push("");
      lines.push(group.label.toUpperCase());
      group.items.forEach((item) => {
        const tag = item.buy ? " (" + item.buy.toLowerCase() + ")" : "";
        lines.push("• " + item.name + " — " + item.qtyLabel + tag);
        if (item.ko) lines.push("  " + item.ko);
        if (item.hint) lines.push("  " + item.hint);
      });
    });
    lines.push("");
    lines.push("DAY BY DAY");
    plan.days.forEach((day) => {
      lines.push("");
      lines.push("Day " + (day.index + 1) + " · " + formatCal(plan.calories) + " kcal");
      day.meals.forEach((meal) => {
        lines.push(SLOT_LABEL[meal.slot] + ": " + meal.name + " (" + formatCal(meal.shown) + ")");
      });
    });
    lines.push("");
    lines.push("Salt, pepper, and chili flakes are not listed.");
    return lines.join("\n");
  }

  globalThis.GroceryCalc = {
    mealById,
    mealKcal,
    ingredientKcal,
    ready,
    buildPlan,
    formatCal,
    formatQty,
    hintFor,
    scaleSentence,
    periodName,
    SLOT_LABEL,
    dayMeals,
  };
})();
