let mode = "hedge";
let outcomes = 2;
const STEP = 0.01;

const saved = {};
const FIELDS = ["stake", "total", "favour", "odds1", "odds2", "odds3", "odds4", "boost"];


function readOdds(text) {
  text = String(text).trim().replace(",", ".");
  if (text === "") return NaN;
  return Number(text);
}

// Reads the odds boost box. Empty means no boost (0%).
function readBoost() {
  const text = document.getElementById("boost").value.replace("%", "").trim();
  if (text === "") return 0;
  return readOdds(text);
}

// Example: odds 3.00 with a 15% boost = 3.00 * 1.15 = 3.45
function boostOdds(odds, boost) {
  return odds * (1 + boost / 100);
}

// Shows the new odds inside the odds box while typing.
function showBoostedOdds() {
  const odds = readOdds(document.getElementById("odds1").value);
  const boost = readBoost();
  const show = odds > 1 && boost > 0;
  document.getElementById("new-odds").textContent = show
    ? "→ " + oddsText(boostOdds(odds, boost))
    : "";
}

// Shows 2 to 4 decimals, only as many as needed: 2.42, 2.415, 2.4035
function oddsText(x) {
  let text = x.toFixed(4);
  while (text.endsWith("0") && text.split(".")[1].length > 2) text = text.slice(0, -1);
  return text;
}

function euro(x) {
  return "€" + x.toFixed(2);
}

function profitCell(x) {
  if (Math.abs(x) < 0.005) x = 0;
  const cls = x >= 0 ? "pos" : "neg";
  const sign = x >= 0 ? "+" : "−";
  return `<span class="${cls}">${sign}${euro(Math.abs(x))}</span>`;
}


function sharesUnbiased(odds) {
  let sumInv = 0;
  for (const o of odds) sumInv += 1 / o;
  return odds.map(o => (1 / o) / sumInv);
}

function sharesTowards(odds, f) {
  let othersInv = 0;
  odds.forEach((o, i) => { if (i !== f) othersInv += 1 / o; });
  if (othersInv >= 1) return null;
  return odds.map((o, i) => (i === f ? 1 - othersInv : 1 / o));
}

function sharesAgainst(odds, f) {
  let othersInv = 0;
  odds.forEach((o, i) => { if (i !== f) othersInv += 1 / o; });
  const left = 1 - 1 / odds[f];
  return odds.map((o, i) => (i === f ? 1 / odds[f] : left * (1 / o) / othersInv));
}

function roundTo(x, step) {
  return Math.round(x / step) * step;
}

function splitTotal(total, shares, step, odds, breakEven = []) {
  const units = Math.floor(total / step + 1e-9);
  const base = shares.map((s, i) =>
    breakEven.includes(i) ? Math.ceil(s * units - 1e-9) : Math.floor(s * units + 1e-9));
  let left = units - base.reduce((a, b) => a + b, 0);

  const free = shares.map((s, i) => i).filter(i => !breakEven.includes(i));
  const payback = i => base[i] * odds[i];

  while (left > 0) {
    let lowest = free[0];
    for (const i of free) if (payback(i) < payback(lowest)) lowest = i;
    base[lowest] += 1;
    left--;
  }
  while (left < 0) {
    let highest = free[0];
    for (const i of free) if (payback(i) > payback(highest)) highest = i;
    base[highest] -= 1;
    left++;
  }

  return base.map(u => u * step);
}

function profitsFor(stakes, odds) {
  const total = stakes.reduce((a, b) => a + b, 0);
  return { total, list: stakes.map((s, i) => s * odds[i] - total) };
}


function tabKey() {
  return mode + "-" + outcomes;
}

function saveTab() {
  const data = {};
  for (const id of FIELDS) data[id] = document.getElementById(id).value;
  data.result = document.getElementById("result").innerHTML;
  saved[tabKey()] = data;
}

function loadTab() {
  const data = saved[tabKey()];
  for (const id of FIELDS) {
    if (id === "favour") {
      document.getElementById(id).value = data ? data[id] : "0";
    } else {
      document.getElementById(id).value = data ? data[id] : "";
    }
  }
  document.getElementById("result").innerHTML = data ? data.result : "";
  showBoostedOdds();
}

function setMode(m) {
  saveTab();
  mode = m;
  document.getElementById("mode-hedge").classList.toggle("active", m === "hedge");
  document.getElementById("mode-funds").classList.toggle("active", m === "funds");
  updateForm();
  loadTab();
}

function setOutcomes(n) {
  saveTab();
  outcomes = n;
  for (const k of [2, 3, 4]) {
    document.getElementById("tab-" + k).classList.toggle("active", k === n);
  }
  updateForm();
  loadTab();
}

// Bet 0 is the original bet. With 2 outcomes there is only one hedge bet,
// so it doesn't need a number.
function betName(i) {
  if (i === 0) return "Original bet";
  return outcomes === 2 ? "Hedge bet" : "Hedge bet " + i;
}

function updateForm() {
  const hedge = mode === "hedge";

  document.getElementById("mode-text").textContent = hedge
    ? "You've already placed one bet. Enter its stake and odds, plus the odds on the other outcome(s)."
    : "Enter how much money you have in total and the odds for every outcome. We'll split it for you.";

  document.getElementById("funds-fields").classList.toggle("hidden", hedge);
  document.getElementById("stake-head").classList.toggle("hidden", !hedge);
  document.querySelectorAll(".stake-col").forEach(td => td.classList.toggle("hidden", !hedge));

  for (let i = 1; i <= 4; i++) {
    document.getElementById("row" + i).classList.toggle("hidden", i > outcomes);
    document.getElementById("label" + i).textContent = hedge
      ? betName(i - 1)
      : "Outcome " + i;
  }

  const fav = document.getElementById("favour");
  fav.innerHTML = "";
  for (let i = 1; i <= outcomes; i++) {
    fav.innerHTML += `<option value="${i - 1}">Outcome ${i}</option>`;
  }
}


// Runs every time a value changes.
// showErrors is false while typing, so half-typed odds like "1." don't show an error.
function calculate(showErrors) {
  const box = document.getElementById("result");
  const step = STEP;

  function stop(message) {
    box.innerHTML = showErrors && message ? `<div class="error">${message}</div>` : "";
  }

  // Wait until every needed box has a value
  const needed = [mode === "hedge" ? "stake" : "total"];
  for (let i = 1; i <= outcomes; i++) needed.push("odds" + i);
  if (needed.some(id => document.getElementById(id).value.trim() === "")) {
    stop("");
    return;
  }

  const odds = [];
  for (let i = 1; i <= outcomes; i++) {
    odds.push(readOdds(document.getElementById("odds" + i).value));
  }
  if (odds.some(o => isNaN(o) || o <= 1)) {
    stop("Please enter valid odds for every bet (decimal odds must be above 1).");
    return;
  }

  const boost = readBoost();
  if (isNaN(boost) || boost < 0) {
    stop("Please enter a valid odds boost, like 15 for 15% (or leave it empty).");
    return;
  }
  odds[0] = boostOdds(odds[0], boost);

  const amount = readOdds(document.getElementById(needed[0]).value);
  if (isNaN(amount) || amount <= 0) {
    stop("Please enter a valid amount above 0.");
    return;
  }

  if (mode === "hedge") {
    calculateHedge(odds, step, box);
  } else {
    calculateFunds(odds, step, box);
  }
}

function calculateHedge(odds, step, box) {
  const S = readOdds(document.getElementById("stake").value);

  const strategies = [
    { name: "Unbiased",                    cls: "group-unbiased", shares: sharesUnbiased(odds), roundUp: false },
    { name: "Biased towards original bet", cls: "group-original", shares: sharesTowards(odds, 0), roundUp: true },
    { name: "Biased towards hedge bet" + (outcomes > 2 ? "s" : ""), cls: "group-hedge", shares: sharesAgainst(odds, 0), roundUp: false },
  ];

  const names = odds.map((o, i) => betName(i));

  let html = tableStart();
  for (const s of strategies) {
    html += `<tr class="group ${s.cls}"><td colspan="5">${s.name}</td></tr>`;
    if (s.shares === null) {
      html += notPossibleRow();
      continue;
    }
    const total = S / s.shares[0];
    const exact = s.shares.map(x => x * total);
    const stakes = exact.map((x, i) => {
      if (i === 0) return S;
      return s.roundUp ? Math.ceil(x / step - 1e-9) * step : roundTo(x, step);
    });

    html += rows(names, stakes, odds);
  }
  box.innerHTML = html + "</table>";
}

function calculateFunds(odds, step, box) {
  const T = readOdds(document.getElementById("total").value);
  const f = Number(document.getElementById("favour").value);
  const favName = "Outcome " + (f + 1);

  const others = odds.map((o, i) => i).filter(i => i !== f);
  const strategies = [
    { name: "Unbiased",                  cls: "group-unbiased", shares: sharesUnbiased(odds), breakEven: [] },
    { name: "Biased towards " + favName, cls: "group-original", shares: sharesTowards(odds, f), breakEven: others },
    { name: "Biased towards the other outcome" + (outcomes > 2 ? "s" : ""), cls: "group-hedge", shares: sharesAgainst(odds, f), breakEven: [f] },
  ];

  const names = odds.map((o, i) => "Outcome " + (i + 1));

  let html = tableStart();
  for (const s of strategies) {
    html += `<tr class="group ${s.cls}"><td colspan="5">${s.name}</td></tr>`;
    if (s.shares === null) {
      html += notPossibleRow();
      continue;
    }
    const stakes = splitTotal(T, s.shares, step, odds, s.breakEven);
    html += rows(names, stakes, odds);
  }
  box.innerHTML = html + "</table>";
}


function tableStart() {
  return `<table class="results">
    <tr><th>Bet</th><th>Stake</th><th>Odds</th><th>Return</th><th>Profit if this wins</th></tr>`;
}

function notPossibleRow() {
  return `<tr><td colspan="5" class="na">Not possible with these odds
    (the other outcomes' odds are too short to break even).</td></tr>`;
}

function rows(names, stakes, odds) {
  const p = profitsFor(stakes, odds);
  let html = "";
  names.forEach((name, i) => {
    html += `<tr>
      <td>${name}</td><td>${euro(stakes[i])}</td><td>${oddsText(odds[i])}</td>
      <td>${euro(stakes[i] * odds[i])}</td><td>${profitCell(p.list[i])}</td></tr>`;
  });
  html += `<tr class="total"><td>Total staked</td><td>${euro(p.total)}</td><td></td><td></td><td></td></tr>`;
  return html;
}

updateForm();

// "input" happens on every key press, "change" when you leave a box.
const card = document.querySelector(".card");
card.addEventListener("input", () => calculate(false));
card.addEventListener("change", () => calculate(true));
