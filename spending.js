// Spending: import bank statements (PDF or CSV), sort transactions into
// categories and show where the money goes. Statements are read in the
// browser; only the transactions are saved (to the owner-only
// `transactions` table, see transactions.sql).
(() => {
  const OM = window.OM;
  const { sb, $, el, gbp, MONTHS } = OM;

  // Every transaction is one of: everyday spending, a bill or regular payment, or not spending.
  const EVERYDAY = ["Groceries", "Eating out", "Shopping", "Home & DIY", "Fuel & car", "Pets", "Health & beauty", "Entertainment",
    "Travel", "Kids & family", "Gifts", "Cash", "Sent to people", "Charges & interest", "Other"];
  const BILLS = ["Mortgage & rent", "Bills", "Insurance", "Subscriptions"];
  const NOT = ["Transfers", "Card repayments", "Savings & investing", "Income", "Not spending"];
  const ALL_CATS = [...EVERYDAY, ...BILLS, ...NOT];
  const KIND = {}; EVERYDAY.forEach(c => KIND[c] = "spend"); BILLS.forEach(c => KIND[c] = "bill"); NOT.forEach(c => KIND[c] = "not");
  const KIND_LABEL = { spend: "Everyday spending", bill: "Bills and regular payments", not: "Not spending" };
  const BIG = 2000; // purchases this size or more are left out of the totals when imported

  // Name keywords → category. First match wins.
  const KEYWORDS = [
    ["Card repayments", ["CREDIT CARD", "BARCLAYCARD", "AMEX", "AMERICAN EXPRESS", "CAPITAL ONE", "MBNA", "VANQUIS", "AQUA CARD", "NEWDAY", "HALIFAX CC", "CC PAYMENT", "TESCO BANK", "VIRGIN MONEY CC", "JAJA", "ZOPA CARD"]],
    ["Savings & investing", ["TRADING 212", "TRADING212", "VANGUARD", "MONEYBOX", "CHIP ", "PLUM ", "NS&I", "PREMIUM BOND", "FREETRADE", "HARGREAVES", "NUTMEG", "WEALTHIFY", " ISA", "SAVER", "SAVINGS"]],
    ["Mortgage & rent", ["MORTGAGE", " RENT", "LETTING"]],
    ["Insurance", ["INSURANCE", "ADMIRAL", "AVIVA", "DIRECT LINE", "LV=", "HASTINGS", "PETPLAN", "LEGAL & GENERAL", "VITALITY"]],
    ["Groceries", ["TESCO", "ASDA", "ALDI", "LIDL", "SAINSBURY", "MORRISON", "CO-OP", "COOP ", "ICELAND", "WAITROSE", "M&S FOOD", "SPAR ", "ONE STOP", "FARMFOODS", "B&M", "HOME BARGAINS", "GATESBY STORES", "OCADO"]],
    ["Eating out", ["MCDONALD", "GREGGS", "COSTA", "STARBUCKS", "KFC", "BURGER KING", "SUBWAY", "DOMINO", "PIZZA", "JUST EAT", "JUSTEAT", "DELIVEROO", "UBER *EATS", "UBER EATS", "FOODHUB", "NANDO", "ELIOR", "BIDVEST NOONAN", "WETHERSPOON", "TOBY CARVERY", "CAFE", "COFFEE", "RESTAURANT", "TAKEAWAY", "CHIPPY", "HOTEL", " PUB", " INN", " BAR "]],
    ["Home & DIY", ["B & Q", "B&Q", "SCREWFIX", "TOOLSTATION", "WICKES", "DUNELM", "IKEA", "HOMEBASE", "WILKO", "THE RANGE"]],
    ["Shopping", ["AMZN", "AMAZON", "EBAY", "ARGOS", "PAYPAL", "WOWCHER", "ALIPAY", "TEMU", "SHEIN", "NEXT ", "PRIMARK", "ASOS", "CURRYS", "JD SPORTS", "TK MAXX", "SPORTS DIRECT", "MOBILE PHONE", "LETTERFEST", "ETSY", "VINTED", "KLARNA", "CLEARPAY"]],
    ["Fuel & car", ["SHELL", "BP ", "ESSO", "TEXACO", "RONTEC", "JET ", "GULF", "MOTO ", "HALFORDS", "PINNACLE CARS", "KWIK FIT", "PARKING", "DVLA", "MOT ", "CAR WASH", "TYRES", "RINGGO", "PAYBYPHONE"]],
    ["Pets", ["JOLLYES", "PETS AT HOME", "VET", "PET "]],
    ["Subscriptions", ["APPLE.COM", "SPOTIFY", "NETFLIX", "YOUTUBE", "DISNEY", "PRIME VIDEO", "MEMBER SUB", "PATREON", "XBOX", "PLAYSTATION", "NOW TV", "AUDIBLE", "ICLOUD", "GOOGLE ", "MICROSOFT", "CHATGPT", "OPENAI", "CLAUDE"]],
    ["Health & beauty", ["BOOTS", "SUPERDRUG", "PHARMACY", "DENTAL", "OPTICIAN", "SPECSAVERS", "BARBER", "HAIR", "GYM", "PUREGYM"]],
    ["Entertainment", ["CINEMA", "ODEON", "VUE ", "TICKETMASTER", "STEAM", "NINTENDO", "BET", "LOTTERY"]],
    ["Travel", ["TRAINLINE", "LNER", "NORTHERN", "UBER", "BOLT", "EASYJET", "RYANAIR", "JET2", "BOOKING.COM", "AIRBNB", "PREMIER INN", "TRAVELODGE"]],
    ["Kids & family", ["MOTHERCARE", "SMYTHS", "NURSERY", "CHILDCARE"]],
  ];
  const OUT_TYPES = ["DEB", "FPO", "DD", "SO", "CPT", "CHG", "FEE", "MPO", "PAY", "BP"];
  const IN_TYPES = ["FPI", "MPI", "DEP", "BGC", "CR", "COR"];
  const PAY_TYPES = ["TFR", "FPO", "FPI", "SO", "MPO", "MPI", "BGC", "DEP"];

  const merchantKey = (desc) => {
    let d = String(desc || "").toUpperCase();
    if (d.includes("*")) d = d.split("*")[0];
    d = d.split(/\s+/).filter(t => !/\d/.test(t)).join(" ").trim();
    return d || String(desc || "").toUpperCase().trim();
  };
  // Best guess from the bank's code and the name alone, with the reason.
  function autoCategory(t) { return guess(t).cat; }
  function guess(t) {
    const d = " " + String(t.description || "").toUpperCase() + " ";
    if (t.type === "TFR") return { cat: "Transfers", why: "Transfer" };
    if (t.type === "CPT") return { cat: "Cash", why: "Cash machine" };
    if (t.type === "CHG" || t.type === "FEE" || /\bINT\b|INTEREST|OD INT/.test(d)) return { cat: "Charges & interest", why: "Bank charge" };
    for (const [cat, words] of KEYWORDS) if (words.some(w => d.includes(w))) {
      if (t.amount > 0 && KIND[cat] !== "not") return { cat, why: "Refund" };
      return { cat, why: KIND[cat] === "not" ? (cat === "Card repayments" ? "Credit card repayment" : cat === "Savings & investing" ? "Paid into savings" : cat) : `Looks like ${cat.toLowerCase()}` };
    }
    if (t.amount > 0) return { cat: "Income", why: "Money in" };
    if (t.type === "DD" || t.type === "SO") return { cat: "Bills", why: t.type === "DD" ? "Direct Debit" : "Standing order" };
    if (t.type === "FPO" || t.type === "MPO") return { cat: "Sent to people", why: "Payment to a person" };
    return { cat: "Other", why: "Not sure, so counted as other" };
  }
  const st = () => OM.getState();
  const rules = () => (st().merchantRules ||= {});
  const ownNames = () => (st().ownNames ||= []);
  const ignoredShops = () => (st().ignoredShops ||= []);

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
    const nm = /Document requested by:\s*(?:Mr|Mrs|Ms|Miss|Dr|Mx)\.?\s+([A-Z][a-z]+)\s+([A-Z][A-Za-z'-]+)/.exec(fullText);
    const holder = nm ? [nm[1].toUpperCase(), nm[2].toUpperCase()] : null;
    const sc = /Sort Code\s*([\d-]{8})/.exec(fullText), an = /Account Number\s*(\d{6,10})/.exec(fullText);
    const bank = /Halifax/i.test(fullText) ? "Halifax" : /Lloyds/i.test(fullText) ? "Lloyds" : /Bank of Scotland/i.test(fullText) ? "Bank of Scotland" : "Bank";
    if (an) account = `Account ••${an[1].slice(-4)}`; else if (sc) account = `${bank} ${sc[1]}`;
    // Check direction against the running balance and fix where it disagrees.
    for (let i = 1; i < rows.length; i++) {
      const diff = +(rows[i].balance - rows[i - 1].balance).toFixed(2);
      if (Math.abs(diff - rows[i].amt) < 0.01) rows[i].dir = 1;
      else if (Math.abs(diff + rows[i].amt) < 0.01) rows[i].dir = -1;
    }
    return { account: account || "Imported account", holder, rows: rows.map(r => ({ ...r, amount: r.dir === 1 ? r.amt : -r.amt })) };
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
        if (parsed.holder) {
          const [first, last] = parsed.holder, add = [`${first} ${last}`, `${first[0]} ${last}`].filter(n => !ownNames().includes(n));
          if (add.length) OM.change(() => { ownNames().push(...add); });
        }
        const seen = {};
        const records = parsed.rows.map(r => {
          const base = [parsed.account, r.date, r.description, r.amount.toFixed(2), r.balance == null ? "" : r.balance.toFixed(2)].join("|");
          seen[base] = (seen[base] || 0) + 1;
          const big = r.amount <= -BIG && KIND[autoCategory(r)] !== "not";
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
        + (bigOut ? ` ${bigOut} purchase${bigOut > 1 ? "s" : ""} over ${gbp(BIG, 0)} ${bigOut > 1 ? "were" : "was"} left out of the totals so ${bigOut > 1 ? "they don't" : "it doesn't"} hide your everyday spending. Change this under Not counted.` : "")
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
  let actionFor = null;
  const note = (m, bad) => { $("impMsg").className = bad ? "hint bad" : "hint ok"; $("impMsg").textContent = m; };
  let period = "12m", filterCat = null, filterWhy = null, listKind = "spend", search = "", showAll = false;
  const monthKey = (d) => d.slice(0, 7);
  const label = (k) => `${MONTHS[+k.slice(5, 7) - 1].slice(0, 3)} ${k.slice(2, 4)}`;
  const longLabel = (k) => `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
  const fmtD = (d) => new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  // Work out what each transaction is, and why.
  let C = new Map();
  function classifyAll() {
    C = new Map();
    const names = ownNames().map(n => n.toUpperCase()).filter(Boolean);
    const billNames = (st().bills || []).map(b => b.name.toUpperCase().trim()).filter(n => n.length >= 2);
    // Money that leaves one of your accounts and arrives in another within 3 days.
    const pairs = new Set();
    const ins = txs.filter(t => t.amount > 0);
    txs.filter(t => t.amount < 0).forEach(o => {
      const m = ins.find(i => !pairs.has(i.id) && i.account !== o.account && Math.abs(i.amount + o.amount) < 0.005
        && Math.abs(new Date(i.date) - new Date(o.date)) <= 3 * 864e5);
      if (m) { pairs.add(o.id); pairs.add(m.id); }
    });
    txs.forEach(t => {
      const d = " " + t.description.toUpperCase() + " ";
      let cat, why, chosen = false;
      const rule = t.category || rules()[merchantKey(t.description)];
      if (rule) { cat = rule; why = t.category ? "You chose this" : "Your choice for this shop"; chosen = true; }
      else if (pairs.has(t.id)) { cat = "Transfers"; why = "Matches a payment in your other account"; }
      else if (names.some(n => d.includes(" " + n + " ") || d.includes(" " + n)) && (PAY_TYPES.includes(t.type) || !t.type)) { cat = "Transfers"; why = "Moved between your own accounts"; }
      else {
        ({ cat, why } = guess(t));
        if ((t.type === "DD" || t.type === "SO") && KIND[cat] !== "not") {
          const b = billNames.find(n => new RegExp(`(^|[^A-Z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Z]|$)`).test(d));
          if (b) { cat = KIND[cat] === "bill" ? cat : "Bills"; why = `Matches your ${b[0] + b.slice(1).toLowerCase()} bill`; }
        }
      }
      let kind = KIND[cat] || "spend";
      let shop = false;
      if (t.ignored) { why = t.amount <= -BIG ? "Big purchase, left out" : "You left it out"; kind = "not"; }
      else if (ignoredShops().includes(merchantKey(t.description))) { why = "You always ignore this shop or person"; kind = "not"; shop = true; }
      C.set(t.id, { cat, kind, why, chosen, left: !!t.ignored, shop });
    });
  }
  const info = (t) => C.get(t.id);
  const groupOf = (i) => i.left ? i.why : i.shop ? "Shops and people you ignore" : i.cat === "Transfers" ? "Transfers between your accounts" : i.cat;
  // Spending in a category: money out minus refunds.
  const spent = (list) => list.reduce((s, t) => s - t.amount, 0);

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
    const accts = {};
    txs.forEach(t => { const a = accts[t.account] ||= { n: 0, from: t.date, to: t.date }; a.n++; if (t.date < a.from) a.from = t.date; if (t.date > a.to) a.to = t.date; });
    const ac = $("accts"); ac.innerHTML = "";
    Object.entries(accts).forEach(([a, v]) => ac.appendChild(el("div", "acct", `${a}: ${fmtD(v.from)} to ${fmtD(v.to)}, ${v.n} transactions`)));
    if (!txs.length) return;
    classifyAll();
    if (document.activeElement !== $("ownNames")) $("ownNames").value = ownNames().join(", ");

    const last12 = monthsWindow();
    const allMonths = [...new Set(txs.map(t => monthKey(t.date)))].sort();
    const years = [...new Set(allMonths.map(k => k.slice(0, 4)))].sort().reverse();
    const ps = $("periodSel"), prev = period; ps.innerHTML = "";
    ps.appendChild(new Option(last12.length > 1 ? `Last ${last12.length} months` : "Latest month", "12m"));
    if (years.length > 1 || allMonths.length > 12) ps.appendChild(new Option("All time", "all"));
    years.forEach(y => ps.appendChild(new Option(`${y} (Jan to Dec)`, "y" + y)));
    const og = document.createElement("optgroup"); og.label = "One month";
    allMonths.slice().reverse().forEach(k => og.appendChild(new Option(longLabel(k), k))); ps.appendChild(og);
    period = [...ps.querySelectorAll("option")].some(o => o.value === prev) ? prev : "12m"; ps.value = period;
    const isMonth = /^\d{4}-\d{2}$/.test(period);
    const range = period === "12m" ? last12 : period === "all" ? allMonths : period[0] === "y" ? allMonths.filter(k => k.startsWith(period.slice(1))) : [period];
    // Months shown as bars: the range itself, or the 12 months around a single month.
    const months = isMonth ? last12.includes(period) ? last12 : allMonths.filter(k => k <= period).slice(-12) : range.slice(-24);

    const inPeriod = (t) => range.includes(monthKey(t.date));
    const P = txs.filter(inPeriod);
    const of = (k) => P.filter(t => info(t).kind === k);
    const E = of("spend"), B = of("bill"), N = P.filter(t => info(t).kind === "not" && t.amount < 0);
    const nMonths = range.length;
    const budget = OM.spendingMoney();
    const eTot = spent(E), bTot = spent(B), nTot = spent(N);

    // tiles
    const tiles = $("spendTiles"); tiles.innerHTML = "";
    const tile = (k, v, sub, cls) => { const d = el("div", "total " + (cls || "")); d.append(el("span", "k", k), el("span", "v num", v), el("span", "s", sub)); tiles.appendChild(d); };
    const per = (v) => nMonths > 1 ? `${gbp(v / nMonths, 0)} a month on average` : "";
    // headline: everything you spent in the period
    const firstD = P.length ? P.reduce((m, t) => t.date < m ? t.date : m, P[0].date) : null;
    const lastD = P.length ? P.reduce((m, t) => t.date > m ? t.date : m, P[0].date) : null;
    const pLabel = isMonth ? longLabel(period) : period[0] === "y" ? period.slice(1) : period === "all" ? "all time" : `the last ${nMonths} months`;
    $("spendHead").innerHTML = "";
    const hd = $("spendHead");
    hd.append(el("span", "k", `Total spent, ${pLabel}`), el("span", "v num", gbp(eTot + bTot, 0)),
      el("span", "s", `${gbp(eTot, 0)} everyday spending + ${gbp(bTot, 0)} bills and regular payments${nMonths > 1 ? ` · ${gbp((eTot + bTot) / nMonths, 0)} a month` : ""}${firstD ? ` · ${fmtD(firstD)} to ${fmtD(lastD)}` : ""}`));
    const over = eTot / nMonths - budget;
    tile("Everyday spending", gbp(eTot, 0), budget ? `${per(eTot) || "This month"} · ${over > 0 ? `${gbp(over, 0)} over` : `${gbp(-over, 0)} under`} your ${gbp(budget, 0)}` : per(eTot), over > 0 && budget ? "out" : "in");
    tile("Bills and regular payments", gbp(bTot, 0), per(bTot) || `${B.length} payments`, "");
    tile("Not counted", gbp(nTot, 0), "Transfers, card repayments, savings and anything you left out", "");

    // monthly everyday spending
    const mb = $("spendBars"); mb.innerHTML = "";
    const perMonth = months.map(k => spent(txs.filter(t => monthKey(t.date) === k && info(t).kind === "spend")));
    const max = Math.max(1, budget, ...perMonth);
    months.forEach((k, i) => {
      const b = el("button", "bar" + (period === k ? " sel" : "") + (budget && perMonth[i] > budget ? " neg" : ""));
      b.setAttribute("aria-label", `${longLabel(k)}: ${gbp(perMonth[i], 0)} of everyday spending`);
      const f = el("div", "fill"); f.style.height = `${Math.max(2, perMonth[i] / max * 100)}%`;
      b.append(f, el("span", "v", gbp(perMonth[i], 0)), el("span", "m", label(k)));
      b.onclick = () => { period = period === k ? "12m" : k; render(); };
      mb.appendChild(b);
    });
    mb.style.gridTemplateColumns = `repeat(${months.length}, 1fr)`;
    const line = $("budgetLine");
    if (budget) { line.hidden = false; line.style.bottom = `calc(${budget / max} * (100% - 36px) + 36px)`; line.dataset.label = `Spending money ${gbp(budget, 0)}`; }
    else line.hidden = true;

    // categories, everyday then bills
    const cl = $("catList"); cl.innerHTML = "";
    [["spend", E], ["bill", B]].forEach(([k, list]) => {
      const by = {}; list.forEach(t => { const c = info(t).cat; by[c] = (by[c] || 0) - t.amount; });
      const rows = Object.entries(by).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
      if (!rows.length) return;
      cl.appendChild(el("div", "cat", `${KIND_LABEL[k]} · ${gbp(spent(list), 0)}`));
      const cmax = rows[0][1];
      rows.forEach(([c, v]) => {
        const r = el("button", "catrow" + (filterCat === c ? " on" : "") + (k === "bill" ? " billrow" : ""));
        r.setAttribute("aria-pressed", filterCat === c ? "true" : "false");
        const top = el("div", "cattop"); top.append(el("span", null, c), el("b", "num", `${gbp(v, 0)}${nMonths > 1 ? ` · ${gbp(v / nMonths, 0)}/mo` : ""}`));
        const bar = el("div", "gbar"); const fill = el("div", "gfill"); fill.style.width = `${v / cmax * 100}%`; bar.appendChild(fill);
        r.append(top, bar);
        r.onclick = () => { filterCat = filterCat === c ? null : c; filterWhy = null; listKind = "all"; showAll = false; render(); $("hTx").scrollIntoView({ behavior: "smooth", block: "start" }); };
        cl.appendChild(r);
      });
    });
    if (!E.length && !B.length) cl.appendChild(el("div", "empty", "No spending in this period."));

    // not counted, grouped by reason
    const nc = $("notList"); nc.innerHTML = "";
    const byWhy = {};
    N.forEach(t => { const w = groupOf(info(t)); const g = byWhy[w] ||= { n: 0, v: 0 }; g.n++; g.v -= t.amount; });
    Object.entries(byWhy).sort((a, b) => b[1].v - a[1].v).forEach(([w, g]) => {
      const r = el("button", "srow nrow" + (filterWhy === w ? " on" : ""));
      const l = el("div"); l.append(el("span", null, w), el("small", null, `${g.n} payment${g.n > 1 ? "s" : ""}`));
      r.append(l, el("b", "num", gbp(g.v, 0)));
      r.onclick = () => { filterWhy = filterWhy === w ? null : w; filterCat = null; listKind = "not"; showAll = false; render(); $("hTx").scrollIntoView({ behavior: "smooth", block: "start" }); };
      nc.appendChild(r);
    });
    if (!N.length) nc.appendChild(el("div", "empty", "Nothing left out in this period."));
    const ig = $("ignoredShops"); ig.innerHTML = "";
    $("ignoredWrap").hidden = !ignoredShops().length;
    ignoredShops().slice().sort().forEach(k => {
      const c = el("span", "tagchip"); c.append(el("span", null, k));
      const x = el("button", "x", "×"); x.setAttribute("aria-label", `Count ${k} again`); x.title = "Count again";
      x.onclick = () => { OM.change(() => { st().ignoredShops = ignoredShops().filter(z => z !== k); }); note(`${k} is counted again.`); render(); };
      c.appendChild(x); ig.appendChild(c);
    });

    // top shops (everyday)
    const byM = {}; E.forEach(t => { const k = merchantKey(t.description); const m = byM[k] ||= { n: 0, v: 0 }; m.n++; m.v -= t.amount; });
    const tm = $("topMerch"); tm.innerHTML = "";
    Object.entries(byM).sort((a, b) => b[1].v - a[1].v).slice(0, 8).forEach(([k, m]) => {
      const r = el("div", "srow"); const l = el("div"); l.append(el("span", null, k), el("small", null, `${m.n} payment${m.n > 1 ? "s" : ""}`));
      r.append(l, el("b", "num", gbp(m.v, 0))); tm.appendChild(r);
    });

    // transactions
    document.querySelectorAll("[data-kind]").forEach(b => b.setAttribute("aria-pressed", b.dataset.kind === listKind ? "true" : "false"));
    const filt = filterCat ? `Showing ${filterCat}` : filterWhy ? `Showing: ${filterWhy}` : "";
    $("filterInfo").textContent = filt; $("clearFilter").hidden = !filt;
    const q = search.trim().toUpperCase();
    let list = P.filter(t => {
      const i = info(t);
      if (filterCat && i.cat !== filterCat) return false;
      if (filterWhy) { if (i.kind !== "not" || groupOf(i) !== filterWhy) return false; }
      if (!filterCat && !filterWhy && listKind !== "all" && i.kind !== listKind) return false;
      return !q || t.description.toUpperCase().includes(q);
    }).sort((a, b) => b.date.localeCompare(a.date));
    const tl = $("txList"); tl.innerHTML = "";
    list.slice(0, showAll ? list.length : 60).forEach(t => {
      const i = info(t);
      const r = el("div", "tx k-" + i.kind + (t.ignored ? " off" : ""));
      const l = el("div", "txd"); l.append(el("span", null, t.description));
      const meta = el("small", null, `${fmtD(t.date)} · `); const why = el("em", "why", i.why); meta.appendChild(why); l.appendChild(meta);
      const sel = document.createElement("select"); sel.className = "txcat"; sel.setAttribute("aria-label", `Category for ${t.description}`);
      [["Everyday spending", EVERYDAY], ["Bills and regular payments", BILLS], ["Not spending", NOT]].forEach(([g, cats]) => {
        const og = document.createElement("optgroup"); og.label = g; cats.forEach(c => og.appendChild(new Option(c, c))); sel.appendChild(og);
      });
      sel.value = i.cat; sel.onchange = () => setMerchantCategory(t, sel.value);
      const amt = el("span", "num txamt" + (t.amount > 0 ? " pos" : ""), (t.amount > 0 ? "+" : "") + gbp(Math.abs(t.amount)));
      const mk = merchantKey(t.description);
      const tog = el("button", "chip" + (t.ignored || i.shop ? "" : " on"), t.ignored ? "Left out" : i.shop ? "Ignored" : "Counted");
      tog.setAttribute("aria-expanded", actionFor === t.id ? "true" : "false");
      tog.onclick = () => { if (t.ignored) setIgnored(t, false); else { actionFor = actionFor === t.id ? null : t.id; render(); } };
      if (i.kind === "not" && !t.ignored && !i.shop) { tog.textContent = "Not spending"; tog.className = "chip"; tog.disabled = true; tog.title = "Change the category if this is really spending"; }
      r.append(l, sel, amt, tog);
      if (actionFor === t.id) {
        const n = txs.filter(x => merchantKey(x.description) === mk).length;
        const bar = el("div", "txactions");
        const act = (label, fn, cls) => { const b = el("button", "btn " + (cls || "ghost"), label); b.onclick = () => { actionFor = null; fn(); }; bar.appendChild(b); };
        if (i.shop) act(`Count ${mk} again`, () => { OM.change(() => { st().ignoredShops = ignoredShops().filter(z => z !== mk); }); note(`${mk} is counted again.`); render(); }, "primary");
        else {
          act("Leave out just this payment", () => setIgnored(t, true), "primary");
          act(`Always ignore ${mk}${n > 1 ? ` (${n} payments)` : ""}`, () => { OM.change(() => { if (!ignoredShops().includes(mk)) ignoredShops().push(mk); }); note(`Everything from ${mk} is now ignored. Bring it back from the Not counted box.`); render(); }, "primary");
        }
        act("Cancel", () => render());
        r.appendChild(bar);
      }
      tl.appendChild(r);
    });
    if (!list.length) tl.appendChild(el("div", "empty", "No transactions match."));
    $("moreTx").hidden = showAll || list.length <= 60;
    $("moreTx").textContent = `Show all ${list.length}`;
  }

  function setMerchantCategory(t, cat) {
    const k = merchantKey(t.description);
    const n = txs.filter(x => merchantKey(x.description) === k).length;
    OM.change(() => { if (cat === autoCategory(t)) delete rules()[k]; else rules()[k] = cat; });
    $("impMsg").className = "hint ok";
    $("impMsg").textContent = `${k} is now ${cat}${n > 1 ? ` for all ${n} of its transactions` : ""}${KIND[cat] === "not" ? ", so it's not counted as spending" : ""}.`;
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
  document.querySelectorAll("[data-kind]").forEach(b => b.onclick = () => { listKind = b.dataset.kind; filterCat = null; filterWhy = null; showAll = false; render(); });
  $("clearFilter").onclick = () => { filterCat = null; filterWhy = null; render(); };
  $("ownNames").addEventListener("change", (e) => { const v = e.target.value.split(",").map(x => x.trim().toUpperCase()).filter(Boolean); OM.change(() => { st().ownNames = v; }); render(); });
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
  window.OMSpending = { parsePdf, parseCsv, autoCategory, merchantKey, info: (id) => C.get(id) };
})();
