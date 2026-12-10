// Spending: import bank statements (PDF or CSV), sort transactions into
// categories and show where the money goes. Statements are read in the
// browser; only the transactions are saved (to the owner-only
// `transactions` table, see transactions.sql).
(() => {
  const OM = window.OM;
  const { sb, $, el, gbp, MONTHS } = OM;

  const SPEND_CATS = ["Groceries", "Eating out", "Shopping", "Home & DIY", "Fuel & car", "Bills", "Insurance", "Subscriptions",
    "Pets", "Health & beauty", "Entertainment", "Travel", "Kids & family", "Gifts", "Cash", "Sent to people", "Charges & interest", "Other"];
  const NOT_SPENDING = ["Transfers", "Income"];
  const BIG = 2000; // purchases this size or more are left out of the totals when imported
  const ALL_CATS = [...SPEND_CATS, ...NOT_SPENDING];

  // Merchant name keywords → category. First match wins.
  const KEYWORDS = [
    ["Groceries", ["TESCO", "ASDA", "ALDI", "LIDL", "SAINSBURY", "MORRISON", "CO-OP", "COOP ", "ICELAND", "WAITROSE", "M&S FOOD", "SPAR ", "ONE STOP", "FARMFOODS", "B&M", "HOME BARGAINS", "GATESBY STORES", "OCADO"]],
    ["Eating out", ["MCDONALD", "GREGGS", "COSTA", "STARBUCKS", "KFC", "BURGER KING", "SUBWAY", "DOMINO", "PIZZA", "JUST EAT", "JUSTEAT", "DELIVEROO", "UBER *EATS", "UBER EATS", "FOODHUB", "NANDO", "ELIOR", "BIDVEST NOONAN", "WETHERSPOON", "TOBY CARVERY", "CAFE", "COFFEE", "RESTAURANT", "TAKEAWAY", "CHIPPY", "HOTEL", " PUB", " INN", " BAR "]],
    ["Home & DIY", ["B & Q", "B&Q", "SCREWFIX", "TOOLSTATION", "WICKES", "DUNELM", "IKEA", "HOMEBASE", "WILKO", "THE RANGE"]],
    ["Shopping", ["AMZN", "AMAZON", "EBAY", "ARGOS", "PAYPAL", "WOWCHER", "ALIPAY", "TEMU", "SHEIN", "NEXT ", "PRIMARK", "ASOS", "CURRYS", "JD SPORTS", "TK MAXX", "SPORTS DIRECT", "SMYTHS", "MOBILE PHONE", "LETTERFEST", "ETSY", "VINTED"]],
    ["Fuel & car", ["SHELL", "BP ", "ESSO", "TEXACO", "RONTEC", "JET ", "GULF", "MOTO ", "HALFORDS", "PINNACLE CARS", "KWIK FIT", "PARKING", "DVLA", "MOT ", "CAR WASH", "TYRES", "RINGGO", "PAYBYPHONE"]],
    ["Insurance", ["INSURANCE", "ADMIRAL", "AVIVA", "DIRECT LINE", "LV=", "HASTINGS", "PETPLAN"]],
    ["Pets", ["JOLLYES", "PETS AT HOME", "VET", "PET "]],
    ["Subscriptions", ["APPLE.COM", "SPOTIFY", "NETFLIX", "YOUTUBE", "DISNEY", "PRIME VIDEO", "MEMBER SUB", "PATREON", "XBOX", "PLAYSTATION", "NOW TV", "AUDIBLE", "ICLOUD", "GOOGLE ", "MICROSOFT", "CHATGPT", "OPENAI", "CLAUDE"]],
    ["Health & beauty", ["BOOTS", "SUPERDRUG", "PHARMACY", "DENTAL", "OPTICIAN", "SPECSAVERS", "BARBER", "HAIR", "GYM", "PUREGYM"]],
    ["Entertainment", ["CINEMA", "ODEON", "VUE ", "TICKETMASTER", "STEAM", "NINTENDO", "BET", "LOTTERY"]],
    ["Travel", ["TRAINLINE", "LNER", "NORTHERN", "UBER", "BOLT", "EASYJET", "RYANAIR", "JET2", "BOOKING.COM", "AIRBNB", "PREMIER INN", "TRAVELODGE"]],
    ["Kids & family", ["MOTHERCARE", "BOOTS BABY", "SMYTHS", "NURSERY", "CHILDCARE"]],
  ];
  const OUT_TYPES = ["DEB", "FPO", "DD", "SO", "CPT", "CHG", "FEE", "MPO", "PAY", "BP"];
  const IN_TYPES = ["FPI", "MPI", "DEP", "BGC", "CR", "COR"];

  const merchantKey = (desc) => {
    let d = String(desc || "").toUpperCase();
    if (d.includes("*")) d = d.split("*")[0];
    d = d.split(/\s+/).filter(t => !/\d/.test(t)).join(" ").trim();
    return d || String(desc || "").toUpperCase().trim();
  };
  function autoCategory(t) {
    const d = " " + String(t.description || "").toUpperCase() + " ";
    if (t.type === "TFR") return "Transfers";
    if (t.type === "CPT") return "Cash";
    if (t.type === "CHG" || t.type === "FEE" || /\bINT\b|INTEREST|OD INT/.test(d)) return "Charges & interest";
    for (const [cat, words] of KEYWORDS) if (words.some(w => d.includes(w))) return cat;
    if (t.amount > 0) return "Income";
    if (t.type === "DD" || t.type === "SO") return "Bills";
    if (t.type === "FPO" || t.type === "MPO") return "Sent to people";
    return "Other";
  }
  const rules = () => (OM.getState().merchantRules ||= {});
  const categoryOf = (t) => t.category || rules()[merchantKey(t.description)] || autoCategory(t);

  // ---------------------------------------------------------------- parsing
  const MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
  const num = (s) => parseFloat(String(s).replace(/[£,\s]/g, ""));
  const isMoney = (s) => /^-?£?[\d,]+\.\d{2}$/.test(String(s).trim());
  const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  let pdfjsReady = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    pdfjsReady ||= new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"; res(window.pdfjsLib); };
      s.onerror = () => rej(new Error("Couldn't load the PDF reader. Check your connection and try again."));
      document.head.appendChild(s);
    });
    return pdfjsReady;
  }

  async function parsePdf(buf) {
    const pdfjs = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: buf }).promise;
    const rows = []; let account = null, fullText = "";
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width }));
      fullText += items.map(i => i.s).join(" ") + "\n";
      const inX = items.filter(i => /^Money In/.test(i.s)).map(i => i.x + i.w / 2);
      const outX = items.filter(i => /^Money Out/.test(i.s)).map(i => i.x + i.w / 2);
      const med = (a) => a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : null;
      const xIn = med(inX), xOut = med(outX);
      // group into lines by y
      const lines = [];
      items.sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => {
        const line = lines.find(l => Math.abs(l.y - it.y) < 3);
        if (line) line.items.push(it); else lines.push({ y: it.y, items: [it] });
      });
      for (const line of lines) {
        const its = line.items.sort((a, b) => a.x - b.x).filter(i => i.s !== "." && i.s !== "blank.");
        if (!its.length) continue;
        const dm = /^(\d{2}) ([A-Z][a-z]{2}) (\d{2})$/.exec(its[0].s);
        if (!dm || !MON[dm[2]]) continue;
        const money = its.map((it, idx) => ({ it, idx })).filter(o => isMoney(o.it.s));
        if (money.length < 2) continue;
        const amtO = money[money.length - 2], balO = money[money.length - 1];
        let typeIdx = -1;
        for (let k = amtO.idx - 1; k > 0; k--) if (/^[A-Z]{2,4}$/.test(its[k].s)) { typeIdx = k; break; }
        const type = typeIdx > 0 ? its[typeIdx].s : null;
        const desc = its.slice(1, typeIdx > 0 ? typeIdx : amtO.idx).map(i => i.s).join(" ").replace(/\s+/g, " ").trim();
        const ax = amtO.it.x + amtO.it.w / 2;
        let dir = 0;
        if (xIn != null && xOut != null) dir = Math.abs(ax - xIn) < Math.abs(ax - xOut) ? 1 : -1;
        else if (OUT_TYPES.includes(type)) dir = -1; else if (IN_TYPES.includes(type)) dir = 1;
        rows.push({ date: iso(2000 + +dm[3], MON[dm[2]], +dm[1]), description: desc, type, amt: Math.abs(num(amtO.it.s)), balance: num(balO.it.s), dir });
      }
    }
    const sc = /Sort Code\s*([\d-]{8})/.exec(fullText), an = /Account Number\s*(\d{6,10})/.exec(fullText);
    const bank = /Halifax/i.test(fullText) ? "Halifax" : /Lloyds/i.test(fullText) ? "Lloyds" : /Bank of Scotland/i.test(fullText) ? "Bank of Scotland" : "Bank";
    if (an) account = `Account ••${an[1].slice(-4)}`; else if (sc) account = `${bank} ${sc[1]}`;
    // Check direction against the running balance and fix where it disagrees.
    for (let i = 1; i < rows.length; i++) {
      const diff = +(rows[i].balance - rows[i - 1].balance).toFixed(2);
      if (Math.abs(diff - rows[i].amt) < 0.01) rows[i].dir = 1;
      else if (Math.abs(diff + rows[i].amt) < 0.01) rows[i].dir = -1;
    }
    return { account: account || "Imported account", rows: rows.map(r => ({ ...r, amount: r.dir === 1 ? r.amt : -r.amt })) };
  }

  function splitCsvLine(line) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
    }
    out.push(cur); return out.map(s => s.trim());
  }
  function parseDate(s) {
    s = String(s).trim();
    let m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(s);
    if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return iso(y, +m[2], +m[1]); }
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return iso(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{2,4})$/.exec(s);
    if (m && MON[m[2][0].toUpperCase() + m[2].slice(1, 3).toLowerCase()]) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return iso(y, MON[m[2][0].toUpperCase() + m[2].slice(1, 3).toLowerCase()], +m[1]); }
    return null;
  }
  function parseCsv(text) {
    const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return { account: null, rows: [] };
    const head = splitCsvLine(lines[0]).map(h => h.toLowerCase());
    const find = (...words) => head.findIndex(h => words.some(w => h.includes(w)));
    const iDate = find("date"), iDesc = find("description", "details", "narrative", "merchant", "name", "reference", "payee");
    const iType = find("type"), iDebit = find("debit", "paid out", "money out", "out"), iCredit = find("credit", "paid in", "money in", " in");
    const iAmt = head.findIndex(h => h === "amount" || h.startsWith("amount")), iBal = find("balance");
    const iAcct = find("account number"), iSort = find("sort code");
    if (iDate < 0 || iDesc < 0 || (iAmt < 0 && iDebit < 0 && iCredit < 0)) throw new Error("That CSV doesn't have the columns I need (a date, a description and an amount).");
    let account = null;
    const rows = [];
    for (const l of lines.slice(1)) {
      const c = splitCsvLine(l);
      const date = parseDate(c[iDate]); if (!date) continue;
      let amount;
      if (iAmt >= 0 && c[iAmt] !== "") amount = num(c[iAmt]);
      else amount = (iCredit >= 0 && c[iCredit] ? num(c[iCredit]) : 0) - (iDebit >= 0 && c[iDebit] ? num(c[iDebit]) : 0);
      if (isNaN(amount) || amount === 0) continue;
      if (!account && iAcct >= 0 && c[iAcct]) account = `Account ••${c[iAcct].replace(/\D/g, "").slice(-4)}`;
      rows.push({ date, description: c[iDesc].replace(/\s+/g, " "), type: iType >= 0 ? (c[iType] || "").toUpperCase() || null : null, amount, balance: iBal >= 0 && c[iBal] !== "" ? num(c[iBal]) : null });
    }
    return { account: account || "Imported account", rows };
  }

  // ---------------------------------------------------------------- data
  let txs = null, loading = null;
  const uidOf = () => OM.getSession()?.user?.id;
  async function loadTxs() {
    if (txs) return txs;
    loading ||= (async () => {
      const all = []; const size = 1000;
      for (let from = 0; ; from += size) {
        const { data, error } = await sb.from("transactions").select("id,account,date,description,type,amount,balance,category,ignored")
          .eq("user_id", uidOf()).order("date", { ascending: true }).range(from, from + size - 1);
        if (error) { loading = null; throw error; }
        all.push(...data);
        if (data.length < size) break;
      }
      txs = all.map(t => ({ ...t, amount: +t.amount, balance: t.balance == null ? null : +t.balance }));
      return txs;
    })();
    return loading;
  }
  async function importFiles(files) {
    const msg = $("impMsg"); msg.className = "hint"; msg.textContent = "Reading your statements…";
    let added = 0, dupes = 0, read = 0, bigOut = 0; const notes = [];
    try {
      for (const f of files) {
        let parsed;
        if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") parsed = await parsePdf(await f.arrayBuffer());
        else parsed = parseCsv(await f.text());
        if (!parsed.rows.length) { notes.push(`${f.name}: no transactions found`); continue; }
        read += parsed.rows.length;
        const seen = {};
        const records = parsed.rows.map(r => {
          const base = [parsed.account, r.date, r.description, r.amount.toFixed(2), r.balance == null ? "" : r.balance.toFixed(2)].join("|");
          seen[base] = (seen[base] || 0) + 1;
          const big = r.amount <= -BIG && !NOT_SPENDING.includes(autoCategory(r));
          return { user_id: uidOf(), fingerprint: `${base}|${seen[base]}`, account: parsed.account, date: r.date, description: r.description, type: r.type, amount: +r.amount.toFixed(2), balance: r.balance, source: f.name.slice(0, 120), ignored: big };
        });
        for (let i = 0; i < records.length; i += 500) {
          const { data, error } = await sb.from("transactions").upsert(records.slice(i, i + 500), { onConflict: "user_id,fingerprint", ignoreDuplicates: true }).select("id,fingerprint");
          if (error) throw error;
          added += data.length; dupes += records.slice(i, i + 500).length - data.length;
          bigOut += records.slice(i, i + 500).filter(r => r.ignored && data.some(d => d.fingerprint === r.fingerprint)).length;
        }
      }
      txs = null; loading = null;
      await loadTxs();
      msg.className = "hint ok";
      msg.textContent = `Read ${read} transactions: ${added} new${dupes ? `, ${dupes} already imported` : ""}.`
        + (bigOut ? ` ${bigOut} purchase${bigOut > 1 ? "s" : ""} over ${gbp(BIG, 0)} ${bigOut > 1 ? "were" : "was"} left out of the totals so ${bigOut > 1 ? "they don't" : "it doesn't"} hide your everyday spending. Change this under Big purchases.` : "")
        + (notes.length ? ` ${notes.join(". ")}.` : "");
      period = "12m"; render();
    } catch (e) {
      msg.className = "hint bad";
      msg.textContent = /relation .*transactions.* does not exist|Could not find the table/i.test(e.message || "")
        ? "The transactions table hasn't been set up yet. Run transactions.sql in Supabase first (see the README)."
        : `Couldn't import: ${e.message || e}`;
    }
  }

  // ---------------------------------------------------------------- view
  let period = "12m", filterCat = null, search = "", showAll = false, showTransfers = false;
  const monthKey = (d) => d.slice(0, 7);
  const label = (k) => `${MONTHS[+k.slice(5, 7) - 1].slice(0, 3)} ${k.slice(2, 4)}`;
  const longLabel = (k) => `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
  const isSpend = (t) => !t.ignored && !NOT_SPENDING.includes(categoryOf(t));

  function monthsWindow() {
    if (!txs.length) return [];
    const last = monthKey(txs[txs.length - 1].date);
    let y = +last.slice(0, 4), m = +last.slice(5, 7); const out = [];
    for (let i = 0; i < 12; i++) { out.unshift(`${y}-${String(m).padStart(2, "0")}`); m--; if (!m) { m = 12; y--; } }
    const first = monthKey(txs[0].date);
    return out.filter(k => k >= first);
  }

  async function render() {
    const view = $("spendView"); if (view.hidden) return;
    try { await loadTxs(); }
    catch (e) {
      $("spendBody").hidden = true;
      $("impMsg").className = "hint bad";
      $("impMsg").textContent = /does not exist|Could not find the table/i.test(e.message || "")
        ? "Almost ready: run transactions.sql in Supabase to create the table for your statements (see the README)."
        : "Couldn't load your transactions. Check your connection and reload.";
      return;
    }
    $("spendBody").hidden = !txs.length;
    $("emptySpend").hidden = !!txs.length;
    // accounts covered
    const accts = {};
    txs.forEach(t => { const a = accts[t.account] ||= { n: 0, from: t.date, to: t.date }; a.n++; if (t.date < a.from) a.from = t.date; if (t.date > a.to) a.to = t.date; });
    const ac = $("accts"); ac.innerHTML = "";
    const fmtD = (d) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    Object.entries(accts).forEach(([a, v]) => ac.appendChild(el("div", "acct", `${a}: ${fmtD(v.from)} to ${fmtD(v.to)}, ${v.n} transactions`)));
    if (!txs.length) return;

    const months = monthsWindow();
    const ps = $("periodSel"), prev = period; ps.innerHTML = "";
    ps.appendChild(new Option(months.length > 1 ? `Last ${months.length} months` : "All", "12m"));
    months.slice().reverse().forEach(k => ps.appendChild(new Option(longLabel(k), k)));
    period = [...ps.options].some(o => o.value === prev) ? prev : "12m"; ps.value = period;

    const inPeriod = (t) => period === "12m" ? months.includes(monthKey(t.date)) : monthKey(t.date) === period;
    const P = txs.filter(inPeriod);
    const spendTx = P.filter(isSpend);
    const total = spendTx.reduce((s, t) => s - t.amount, 0);
    const nMonths = period === "12m" ? months.length : 1;
    const budget = OM.spendingMoney();
    // category totals
    const byCat = {}; spendTx.forEach(t => { const c = categoryOf(t); byCat[c] = (byCat[c] || 0) - t.amount; });
    const cats = Object.entries(byCat).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
    // tiles
    const tiles = $("spendTiles"); tiles.innerHTML = "";
    const tile = (k, v, s, cls) => { const d = el("div", "total " + (cls || "")); d.append(el("span", "k", k), el("span", "v num", v), el("span", "s", s)); tiles.appendChild(d); };
    tile(period === "12m" ? `Spent, ${nMonths} months` : `Spent in ${longLabel(period)}`, gbp(total, 0), `${spendTx.length} payments`, "out");
    tile("Average a month", gbp(total / nMonths, 0), budget ? `Your spending money is ${gbp(budget, 0)}` : "Across the months shown", "");
    const avg = total / nMonths, over = avg - budget;
    tile(budget ? (over > 0 ? "Over spending money" : "Under spending money") : "Biggest category", budget ? gbp(Math.abs(over), 0) : (cats[0] ? cats[0][0] : "-"),
      budget ? (over > 0 ? "a month on average" : "a month on average to spare") : (cats[0] ? gbp(cats[0][1], 0) : ""), budget ? (over > 0 ? "left neg" : "left") : "");

    // monthly bars
    const mb = $("spendBars"); mb.innerHTML = "";
    const perMonth = months.map(k => txs.filter(t => monthKey(t.date) === k && isSpend(t)).reduce((s, t) => s - t.amount, 0));
    const max = Math.max(1, budget, ...perMonth);
    months.forEach((k, i) => {
      const b = el("button", "bar" + (period === k ? " sel" : "") + (budget && perMonth[i] > budget ? " neg" : ""));
      b.setAttribute("aria-label", `${longLabel(k)}: ${gbp(perMonth[i], 0)} spent`);
      const f = el("div", "fill"); f.style.height = `${Math.max(2, perMonth[i] / max * 100)}%`;
      b.append(f, el("span", "v", gbp(perMonth[i], 0)), el("span", "m", label(k)));
      b.onclick = () => { period = period === k ? "12m" : k; render(); };
      mb.appendChild(b);
    });
    const line = $("budgetLine");
    if (budget) { line.hidden = false; line.style.bottom = `calc(${budget / max} * (100% - 36px) + 36px)`; line.dataset.label = `Spending money ${gbp(budget, 0)}`; }
    else line.hidden = true;

    // categories
    const cl = $("catList"); cl.innerHTML = "";
    const cmax = cats.length ? cats[0][1] : 1;
    cats.forEach(([c, v]) => {
      const r = el("button", "catrow" + (filterCat === c ? " on" : ""));
      r.setAttribute("aria-pressed", filterCat === c ? "true" : "false");
      const top = el("div", "cattop"); top.append(el("span", null, c), el("b", "num", `${gbp(v, 0)}${period === "12m" ? ` · ${gbp(v / nMonths, 0)}/mo` : ""}`));
      const bar = el("div", "gbar"); const fill = el("div", "gfill"); fill.style.width = `${v / cmax * 100}%`; bar.appendChild(fill);
      r.append(top, bar); r.onclick = () => { filterCat = filterCat === c ? null : c; showAll = false; render(); };
      cl.appendChild(r);
    });
    if (!cats.length) cl.appendChild(el("div", "empty", "No spending in this period."));

    // top merchants
    const byM = {}; spendTx.forEach(t => { const k = merchantKey(t.description); const m = byM[k] ||= { n: 0, v: 0 }; m.n++; m.v -= t.amount; });
    const tm = $("topMerch"); tm.innerHTML = "";
    Object.entries(byM).sort((a, b) => b[1].v - a[1].v).slice(0, 8).forEach(([k, m]) => {
      const r = el("div", "srow"); const l = el("div"); l.append(el("span", null, k), el("small", null, `${m.n} payment${m.n > 1 ? "s" : ""}`));
      r.append(l, el("b", "num", gbp(m.v, 0))); tm.appendChild(r);
    });

    // big one-off purchases
    const big = P.filter(t => t.amount <= -500 && !NOT_SPENDING.includes(categoryOf(t))).sort((a, b) => a.amount - b.amount).slice(0, 6);
    $("bigBox").hidden = !big.length;
    const bl = $("bigList"); bl.innerHTML = "";
    big.forEach(t => {
      const r = el("div", "srow" + (t.ignored ? " off" : ""));
      const l = el("div"); l.append(el("span", null, t.description), el("small", null, `${fmtD(t.date)} · ${categoryOf(t)}`));
      const right = el("div", "goal-ctrls"); right.append(el("b", "num", gbp(-t.amount, 0)));
      const btn = el("button", "chip" + (t.ignored ? "" : " on"), t.ignored ? "Left out" : "Included");
      btn.onclick = () => setIgnored(t, !t.ignored);
      right.appendChild(btn); r.append(l, right); bl.appendChild(r);
    });

    // transactions list
    $("filterInfo").textContent = filterCat ? `Showing ${filterCat}` : "";
    $("clearFilter").hidden = !filterCat;
    const q = search.trim().toUpperCase();
    let list = P.filter(t => (showTransfers || filterCat || !NOT_SPENDING.includes(categoryOf(t))) && (!filterCat || categoryOf(t) === filterCat) && (!q || t.description.toUpperCase().includes(q)));
    list = list.slice().sort((a, b) => b.date.localeCompare(a.date));
    const tl = $("txList"); tl.innerHTML = "";
    list.slice(0, showAll ? list.length : 60).forEach(t => {
      const r = el("div", "tx" + (t.ignored ? " off" : ""));
      const l = el("div", "txd"); l.append(el("span", null, t.description), el("small", null, `${fmtD(t.date)}${t.type ? " · " + t.type : ""}`));
      const sel = document.createElement("select"); sel.className = "txcat"; sel.setAttribute("aria-label", `Category for ${t.description}`);
      ALL_CATS.forEach(c => sel.appendChild(new Option(c, c))); sel.value = categoryOf(t);
      sel.onchange = () => setMerchantCategory(t, sel.value);
      const amt = el("span", "num txamt" + (t.amount > 0 ? " pos" : ""), (t.amount > 0 ? "+" : "") + gbp(Math.abs(t.amount)));
      const ig = el("button", "x", t.ignored ? "↺" : "⊘"); ig.title = t.ignored ? "Include in analysis" : "Leave out of analysis";
      ig.setAttribute("aria-label", ig.title); ig.onclick = () => setIgnored(t, !t.ignored);
      r.append(l, sel, amt, ig); tl.appendChild(r);
    });
    if (!list.length) tl.appendChild(el("div", "empty", "No transactions match."));
    $("moreTx").hidden = showAll || list.length <= 60;
    $("moreTx").textContent = `Show all ${list.length}`;
  }

  function setMerchantCategory(t, cat) {
    const k = merchantKey(t.description);
    const auto = autoCategory(t);
    OM.change(() => { if (cat === auto) delete rules()[k]; else rules()[k] = cat; });
    $("impMsg").className = "hint ok";
    const n = txs.filter(x => merchantKey(x.description) === k).length;
    $("impMsg").textContent = `${k} set to ${cat}${n > 1 ? ` for all ${n} of its transactions` : ""}.`;
    render();
  }
  async function setIgnored(t, v) {
    t.ignored = v; render();
    const { error } = await sb.from("transactions").update({ ignored: v }).eq("id", t.id);
    if (error) { t.ignored = !v; render(); $("impMsg").className = "hint bad"; $("impMsg").textContent = "Couldn't save that change. Check your connection and try again."; }
  }

  // ---------------------------------------------------------------- wiring
  const pick = $("stmtFile");
  pick.addEventListener("change", () => { if (pick.files.length) importFiles([...pick.files]); pick.value = ""; });
  const drop = $("dropZone");
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => { const fs = [...e.dataTransfer.files].filter(f => /\.(pdf|csv)$/i.test(f.name)); if (fs.length) importFiles(fs); });
  $("periodSel").onchange = (e) => { period = e.target.value; showAll = false; render(); };
  $("txSearch").addEventListener("input", (e) => { search = e.target.value; showAll = false; render(); });
  $("showTransfers").onchange = (e) => { showTransfers = e.target.checked; render(); };
  $("clearFilter").onclick = () => { filterCat = null; render(); };
  $("moreTx").onclick = () => { showAll = true; render(); };
  $("wipeTx").onclick = async () => {
    if (!confirm("Delete all imported transactions? Your budget isn't affected, and you can import the statements again.")) return;
    const { error } = await sb.from("transactions").delete().eq("user_id", uidOf());
    $("impMsg").className = error ? "hint bad" : "hint ok";
    $("impMsg").textContent = error ? "Couldn't delete them. Try again." : "All imported transactions deleted.";
    txs = null; loading = null; render();
  };
  // tabs
  const tabs = document.querySelectorAll("[data-view]");
  function setView(v) {
    tabs.forEach(t => t.setAttribute("aria-selected", t.dataset.view === v ? "true" : "false"));
    $("budgetView").hidden = v !== "budget"; $("spendView").hidden = v !== "spend";
    document.querySelector(".monthnav").style.visibility = v === "budget" ? "visible" : "hidden";
    if (v === "spend") render();
  }
  tabs.forEach(t => t.onclick = () => setView(t.dataset.view));
  OM.onSignOut(() => { txs = null; loading = null; setView("budget"); });

  // exposed for testing
  window.OMSpending = { parsePdf, parseCsv, autoCategory, merchantKey };
})();
