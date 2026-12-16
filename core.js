// Pure data logic: CSV parsing, cleaning, aggregation, sample data.
// Works in the browser (window.Core) and in Node (require) for tests.
(function (root) {
  "use strict";

  /* CSV: RFC 4180 quotes, ; or , or tab delimiter, BOM, CRLF */
  function detectDelimiter(text) {
    const firstLine = text.slice(0, text.indexOf("\n") >>> 0 || text.length);
    const counts = [";", ",", "\t"].map(d => [d, firstLine.split(d).length]);
    counts.sort((a, b) => b[1] - a[1]);
    return counts[0][0];
  }
  function parseCSV(text) {
    text = text.replace(/^﻿/, "");
    const d = detectDelimiter(text), rows = [];
    let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"' && field === "") q = true;
      else if (c === d) { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return { delimiter: d, rows };
  }

  /* numbers: "1 299,00 zł", "49.90", "1,299.00", "PLN 49,9". dec: the file's decimal separator, if known */
  function parseNumber(raw, dec) {
    if (typeof raw === "number") return raw;
    let s = String(raw ?? "").replace(/[\s  ]/g, "").replace(/[^\d,.\-]/g, "");
    if (!/\d/.test(s)) return NaN;
    const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
    if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (dec && (lc > -1 || ld > -1)) s = lc > -1 ? (dec === "," ? s.replace(",", ".") : s.replace(/,/g, "")) : (dec === "." ? s : s.replace(/\./g, ""));
    else if (lc > -1) s = /^-?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replace(/,/g, "") : s.replace(/,/g, ".");
    else if (ld > -1 && /^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, "");
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  /* dates: ISO, dd.mm.yyyy, dd/mm/yyyy, dd-mm-yyyy, dd.mm.yy, optional time. mdy: month first (US exports).
     Returns "YYYY-MM-DD" or null */
  function parseDate(raw, mdy) {
    const s = String(raw ?? "").trim();
    let y, m, d, r;
    if ((r = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/))) [, y, m, d] = r;
    else if ((r = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4}|\d{2})(?!\d)/))) [, d, m, y] = mdy ? [r[0], r[2], r[1], r[3]] : r;
    else return null;
    y = +y; m = +m; d = +d;
    if (y < 100) y += 2000;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const dateFormat = raw => {
    const s = String(raw ?? "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return "iso";
    return /^\d{4}-/.test(s) ? "iso-time" : s.includes(".") ? "dot" : s.includes("/") ? "slash" : "other";
  };

  /* header mapping by synonyms (PL / EN / UA / RU exports) */
  const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/[^a-zа-яіїєґ0-9]+/g, " ").trim();
  const SYNONYMS = {
    date: ["data", "data zamowienia", "data sprzedazy", "date", "order date", "created at", "created", "дата", "дата замовлення", "дата заказа"],
    order: ["nr zamowienia", "numer zamowienia", "id zamowienia", "zamowienie", "order", "order id", "order number", "номер замовлення", "номер заказа", "заказ"],
    product: ["produkt", "nazwa produktu", "nazwa", "towar", "product", "product name", "item", "товар", "назва товару", "название товара", "продукт"],
    qty: ["ilosc", "ilosc szt", "szt", "qty", "quantity", "кількість", "количество"],
    price: ["cena", "cena brutto", "cena jednostkowa", "price", "unit price", "ціна", "цена"],
    total: ["wartosc", "wartosc brutto", "kwota", "suma", "total", "amount", "line total", "сума", "сумма"],
    channel: ["kanal", "kanal sprzedazy", "zrodlo", "platforma", "channel", "source", "sales channel", "канал", "джерело", "источник"],
    status: ["status", "stan", "status zamowienia", "order status", "статус"],
  };
  function mapHeaders(headers) {
    const map = {}, used = new Set();
    const h = headers.map(norm);
    for (const exact of [true, false]) {
      for (const [key, raw] of Object.entries(SYNONYMS)) {
        if (key in map) continue;
        const list = raw.map(norm);
        const idx = h.findIndex((x, i) => !used.has(i) && (exact ? list.includes(x) : list.some(s => s.length > 3 && x.startsWith(s))));
        if (idx >= 0) { map[key] = idx; used.add(idx); }
      }
    }
    const missing = ["date", "product"].filter(k => !(k in map));
    if (!("price" in map) && !("total" in map)) missing.push("price");
    return { map, missing };
  }

  const CANCELLED = ["anulowane", "anulowano", "anulowany", "cancelled", "canceled", "скасовано", "отменен", "отменено", "отменён"];
  const RETURNED = ["zwrot", "zwrocone", "zwrocono", "returned", "refunded", "return", "повернення", "возврат"];
  const NEGATION = ["nie", "bez", "odrzucony", "odrzucono", "not", "no", "rejected", "denied", "не", "без", "відхилено", "отклонен", "отклонено"];
  function statusKind(raw) {
    const s = norm(raw);
    if (s.split(" ").some(w => NEGATION.includes(w))) return "ok";
    if (CANCELLED.some(x => s.includes(norm(x)))) return "cancelled";
    if (RETURNED.some(x => s.includes(norm(x)))) return "returned";
    return "ok";
  }

  /* clean rows: returns kept rows, rejected rows with reason, and a log of fixes */
  function clean(rows) {
    const headerIdx = rows.findIndex(r => r.some(c => String(c).trim() !== ""));
    if (headerIdx < 0) return { error: "empty" };
    const headers = rows[headerIdx];
    const { map, missing } = mapHeaders(headers);
    if (missing.length) return { error: "columns", missing, headers };
    const fixes = { dateFormats: 0, decimalComma: 0, currencyText: 0, duplicates: 0, cancelled: 0, emptyRows: 0, trimmed: 0 };
    const kept = [], rejected = [], seen = new Set();
    const get = (r, k) => (k in map ? String(r[map[k]] ?? "") : "");
    const body = rows.slice(headerIdx + 1);
    // decimal separator: whichever one is followed by 1-2 digits at the end of an amount
    let dc = 0, dd = 0;
    for (const r of body) for (const k of ["price", "total"]) { const v = get(r, k).replace(/[^\d,.]/g, ""); if (/,\d{1,2}$/.test(v)) dc++; else if (/\.\d{1,2}$/.test(v)) dd++; }
    const dec = dc && !dd ? "," : dd && !dc ? "." : undefined;
    // month first only when some second part is over 12 and no first part is (06/15/2026)
    let firstMax = 0, secondMax = 0;
    for (const r of body) { const x = get(r, "date").trim().match(/^(\d{1,2})[-./](\d{1,2})[-./]\d/); if (x) { firstMax = Math.max(firstMax, +x[1]); secondMax = Math.max(secondMax, +x[2]); } }
    const mdy = secondMax > 12 && firstMax <= 12;
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i], line = i + 1;
      if (!r.some(c => String(c).trim() !== "")) { fixes.emptyRows++; continue; }
      const rawDate = get(r, "date"), date = parseDate(rawDate, mdy);
      if (!date) { rejected.push({ line, reason: "date", raw: r.join(" | ") }); continue; }
      if (dateFormat(rawDate) !== "iso") fixes.dateFormats++;
      const product = get(r, "product").replace(/\s+/g, " ").trim();
      if (product !== get(r, "product")) fixes.trimmed++;
      if (!product) { rejected.push({ line, reason: "product", raw: r.join(" | ") }); continue; }
      const rawQty = get(r, "qty"), qty = rawQty.trim() === "" ? 1 : parseNumber(rawQty, dec);
      const rawPrice = get(r, "price"), rawTotal = get(r, "total");
      for (const v of [rawPrice, rawTotal]) {
        if (/\d,\d/.test(v)) fixes.decimalComma++;
        if (/zł|zl|pln|€|\$|грн|руб/i.test(v)) fixes.currencyText++;
      }
      let price = parseNumber(rawPrice, dec), total = parseNumber(rawTotal, dec);
      if (!Number.isFinite(total) && Number.isFinite(price) && Number.isFinite(qty)) total = price * qty;
      if (!Number.isFinite(price) && Number.isFinite(total) && qty) price = total / qty;
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(total) || total < 0) { rejected.push({ line, reason: "amount", raw: r.join(" | ") }); continue; }
      const kind = statusKind(get(r, "status"));
      if (kind === "cancelled") { fixes.cancelled++; rejected.push({ line, reason: "cancelled", raw: r.join(" | ") }); continue; }
      const order = get(r, "order").trim() || `#${line}`;
      const key = ["order" in map ? order : "", product, qty, total.toFixed(2), date].join("\u0001");
      if (seen.has(key)) { fixes.duplicates++; rejected.push({ line, reason: "duplicate", raw: r.join(" | ") }); continue; }
      seen.add(key);
      kept.push({
        line, date, month: date.slice(0, 7), order, product, qty,
        price: Math.round(price * 100) / 100, total: Math.round(total * 100) / 100,
        channel: get(r, "channel").trim() || "-", kind,
      });
    }
    kept.sort((a, b) => a.date.localeCompare(b.date) || a.order.localeCompare(b.order));
    return { headers, map, kept, rejected, fixes };
  }

  /* aggregates for the dashboard (the Excel file recomputes the same with formulas) */
  function aggregate(kept) {
    const ok = kept.filter(r => r.kind === "ok"), ret = kept.filter(r => r.kind === "returned");
    const sum = a => Math.round(a.reduce((s, r) => s + r.total, 0) * 100) / 100;
    const orders = new Set(ok.map(r => r.order)), retOrders = new Set(ret.map(r => r.order));
    const revenue = sum(ok);
    const group = (rows, key) => {
      const m = new Map();
      for (const r of rows) { const g = m.get(r[key]) || { key: r[key], revenue: 0, qty: 0, orders: new Set() }; g.revenue += r.total; g.qty += r.qty; g.orders.add(r.order); m.set(r[key], g); }
      return [...m.values()].map(g => ({ key: g.key, revenue: Math.round(g.revenue * 100) / 100, qty: g.qty, orders: g.orders.size }));
    };
    const months = group(ok, "month").sort((a, b) => a.key.localeCompare(b.key));
    return {
      revenue, orders: orders.size,
      aov: orders.size ? Math.round((revenue / orders.size) * 100) / 100 : 0,
      returnsValue: sum(ret), returnOrders: retOrders.size,
      returnRate: orders.size + retOrders.size ? retOrders.size / (orders.size + retOrders.size) : 0,
      months, channels: group(ok, "channel").sort((a, b) => b.revenue - a.revenue),
      products: group(ok, "product").sort((a, b) => b.revenue - a.revenue),
      from: kept[0]?.date, to: kept[kept.length - 1]?.date,
    };
  }

  /* deterministic messy sample: a Polish coffee roaster, Jun-Nov 2026 */
  function makeSample() {
    let seed = 20260615;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = a => a[Math.floor(rnd() * a.length)];
    const products = [
      ["Etiopia Yirgacheffe 250 g", 49.9, 9], ["Kolumbia Huila 250 g", 44.9, 10], ["Brazylia Santos 1 kg", 119, 5],
      ["Espresso Blend 1 kg", 129, 6], ["Gwatemala Antigua 250 g", 47.9, 6], ["Kenia AA 250 g", 54.9, 4],
      ["Kawa drip, 10 szt.", 39, 7], ["Filtry papierowe V60", 19.9, 5], ["Młynek ręczny", 189, 2], ["Zestaw prezentowy", 149, 3],
    ];
    const weighted = products.flatMap(p => Array(p[2]).fill(p));
    const channels = ["Allegro", "Allegro", "Sklep internetowy", "Sklep internetowy", "Sklep internetowy", "Stacjonarnie"];
    const perMonth = { 6: 52, 7: 48, 8: 55, 9: 63, 10: 71, 11: 96 };
    const money = (n, style) => {
      const [i, f] = n.toFixed(2).split(".");
      return style === 0 ? `${i},${f} zł` : style === 1 ? `${i}.${f}` : style === 2 ? `${i.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${f}` : `${i},${f}`;
    };
    const fmtDate = (y, m, d, style) => {
      const p = n => String(n).padStart(2, "0");
      return style < 6 ? `${y}-${p(m)}-${p(d)}` : style < 8 ? `${p(d)}.${p(m)}.${y}` : style < 9 ? `${d}.${m}.${y}` : `${p(d)}/${p(m)}/${y}`;
    };
    const lines = [["Data zamówienia", "Nr zamówienia", "Produkt", "Ilość", "Cena brutto", "Wartość", "Kanał", "Status"]];
    let no = 1040;
    for (const [mStr, count] of Object.entries(perMonth)) {
      const m = +mStr, days = new Date(2026, m, 0).getDate();
      for (let k = 0; k < count; k++) {
        const d = 1 + Math.floor(rnd() * days), ch = pick(channels), nItems = rnd() < 0.3 ? 2 : 1, id = `ZN/${2026}/${no++}`;
        const dateStyle = Math.floor(rnd() * 10), moneyStyle = Math.floor(rnd() * 4);
        const r = rnd(), status = r < 0.025 ? "Anulowane" : r < 0.06 ? "Zwrot" : "Zrealizowane";
        const used = new Set();
        for (let it = 0; it < nItems; it++) {
          let p = pick(weighted); while (used.has(p[0])) p = pick(weighted); used.add(p[0]);
          const q = p[1] < 60 && rnd() < 0.35 ? 2 : 1;
          const name = rnd() < 0.05 ? ` ${p[0]}  ` : p[0];
          lines.push([fmtDate(2026, m, d, dateStyle), id, name, String(q), money(p[1], moneyStyle), money(p[1] * q, moneyStyle), ch, status]);
        }
      }
    }
    // realistic export noise: duplicated lines, broken dates, blank lines
    for (const i of [17, 140, 233, 301, 388]) lines.splice(i, 0, lines[i].slice());
    lines[95][0] = "brak daty"; lines[260][0] = "31.09.2026"; lines[410][0] = "";
    lines.splice(200, 0, ["", "", "", "", "", "", "", ""]);
    const q = v => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    return lines.map(r => r.map(q).join(";")).join("\r\n");
  }

  const Core = { parseCSV, parseNumber, parseDate, mapHeaders, statusKind, clean, aggregate, makeSample };
  if (typeof module !== "undefined") module.exports = Core; else root.Core = Core;
})(typeof window !== "undefined" ? window : globalThis);
