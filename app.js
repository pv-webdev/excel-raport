"use strict";
const PORTFOLIO_URL = "../"; // the hub sits one level up, on GitHub Pages and with serve.py
const MAX_BYTES = 20 * 1024 * 1024;
const LOCALE = { pl: "pl-PL", en: "en-GB", uk: "uk-UA", ru: "ru-RU" };
const ROWS_IN_FORMULAS = 5000; // ranges for the unique-order formulas; whole columns elsewhere

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* language */
const LANGS = Object.keys(I18N);
let lang = (() => {
  try { const s = localStorage.getItem("csvxl-lang"); if (LANGS.includes(s)) return s; } catch {}
  for (const l of navigator.languages || []) { const c = l.slice(0, 2).toLowerCase(); if (LANGS.includes(c)) return c; }
  return "pl";
})();
const t = (key, vars = {}) => (I18N[lang][key] ?? I18N.pl[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const money = (n, opts = {}) => new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency: "PLN", maximumFractionDigits: 2, ...opts }).format(n);
const num = n => new Intl.NumberFormat(LOCALE[lang]).format(n);
const pct = n => new Intl.NumberFormat(LOCALE[lang], { style: "percent", maximumFractionDigits: 1 }).format(n);
const compact = n => new Intl.NumberFormat(LOCALE[lang], { notation: "compact", maximumFractionDigits: 1 }).format(n);
const monthName = key => new Intl.DateTimeFormat(LOCALE[lang], { month: "short" }).format(new Date(key + "-15T12:00:00"));
const longDate = iso => new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso + "T12:00:00"));

/* state */
let current = null; // { name, res, agg, wb }
let activeSheet = 0;

/* file input, drag and drop, sample */
const fileInput = $("#file"), drop = $("[data-drop]"), errBox = $("[data-error]");
$$("[data-pick]").forEach(b => b.addEventListener("click", () => fileInput.click()));
fileInput.addEventListener("change", () => { if (fileInput.files[0]) readFile(fileInput.files[0]); fileInput.value = ""; });
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) readFile(f); });
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => { if (drop.contains(e.target)) return; e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) readFile(f); });
$$("[data-sample]").forEach(b => b.addEventListener("click", () => process(Core.makeSample(), "palarnia-ziarno-zamowienia.csv")));
$("[data-sample-csv]").addEventListener("click", () => {
  // BOM so Excel opens Polish characters correctly
  download(new Blob(["﻿" + Core.makeSample()], { type: "text/csv;charset=utf-8" }), "palarnia-ziarno-zamowienia.csv");
});

function showError(msg) { errBox.hidden = false; $("span", errBox).textContent = msg; }
function setLoading(on) { $("[data-idle]").hidden = on; $("[data-loading]").hidden = !on; }

async function readFile(file) {
  errBox.hidden = true;
  if (!/\.(csv|txt)$/i.test(file.name) && !/^text\//.test(file.type)) return showError(t("err.type"));
  if (file.size > MAX_BYTES) return showError(t("err.read"));
  setLoading(true);
  try {
    const buf = await file.arrayBuffer();
    let text;
    // Polish Excel saves CSV in Windows-1250 by default; fall back to it when UTF-8 fails
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch { text = new TextDecoder("windows-1250").decode(buf); }
    await process(text, file.name);
  } catch (e) {
    console.error(e);
    showError(t("err.read"));
  } finally { setLoading(false); }
}

async function process(text, name) {
  errBox.hidden = true;
  if (!text.trim()) return showError(t("err.empty"));
  const parsed = Core.parseCSV(text), res = Core.clean(parsed.rows);
  if (res.error === "empty") return showError(t("err.empty"));
  if (res.error === "columns") {
    return showError(t("err.columns", { cols: res.missing.map(k => t("col." + k)).join(", "), headers: res.headers.filter(Boolean).join(", ") || "-" }));
  }
  if (!res.kept.some(r => r.kind === "ok")) return showError(t("err.nodata"));
  const agg = Core.aggregate(res.kept);
  current = { name, res, agg };
  await renderAll();
  // the hero's 3D shows the first lines of this file breaking apart, getting fixed and flying into the chart
  dispatchEvent(new CustomEvent("csvxl:rows", { detail: showRows(parsed, res) }));
  // the 3D chart in the hero rebuilds itself from this file (bars3d.js)
  dispatchEvent(new CustomEvent("csvxl:data", { detail: res.kept }));
  setLoading(false);
  // if the chart is on screen, let the visitor watch their data grow before moving to the results
  const chart = $("[data-bars3d]")?.getBoundingClientRect();
  if (chart && chart.bottom > 80 && chart.top < innerHeight) {
    const y0 = scrollY;
    await new Promise(r => setTimeout(r, 3000)); // the 3D show of the file takes ~2.8 s
    if (Math.abs(scrollY - y0) > 60) return; // the visitor scrolled on their own meanwhile: don't pull the page
  }
  if (window.lenis) window.lenis.scrollTo("#wyniki", { offset: -80 });
  else $("#wyniki").scrollIntoView({ behavior: "smooth" });
}

/* first data lines of the file, as written and as cleaned: ok, fixed or dropped */
function showRows(parsed, res) {
  const head = parsed.rows.findIndex(r => r.some(c => String(c).trim() !== ""));
  const byLine = new Map(res.kept.map(r => [r.line, r])), dropped = new Set(res.rejected.map(r => r.line));
  const out = [];
  for (let i = head + 1; i < parsed.rows.length && out.length < (innerWidth < 640 ? 6 : 8); i++) {
    const cells = parsed.rows[i];
    if (!cells.some(c => String(c).trim() !== "")) continue;
    const raw = cells.join(parsed.delimiter === "\t" ? "  " : parsed.delimiter), k = byLine.get(i + 1);
    if (k) {
      const fixed = `${k.date} · ${k.product} · ${k.total.toFixed(2)}`;
      const messy = cells.some(c => /zł|zl\b|pln/i.test(c) || /\d,\d/.test(c) || /^\s|\s$|\s{2,}/.test(c));
      out.push({ raw, fixed, kind: cells.includes(k.date) && !messy ? "ok" : "fix" });
    } else if (dropped.has(i + 1)) out.push({ raw, kind: "drop" });
  }
  return out;
}

async function renderAll() {
  if (!current) return;
  const { res, agg, name } = current;
  $("#wyniki").hidden = false; $("#excel").hidden = false;
  $("[data-period]").textContent = t("res.period", { from: longDate(agg.from), to: longDate(agg.to) });
  $("[data-file]").textContent = t("res.file", { name, rows: num(res.kept.length) });

  $("[data-kpis]").innerHTML = [
    ["kpi.revenue", money(agg.revenue, { maximumFractionDigits: 0 }), "", "main"],
    ["kpi.orders", num(agg.orders), "", ""],
    ["kpi.aov", money(agg.aov), "", ""],
    ["kpi.returns", pct(agg.returnRate), t("kpi.returnsSub", { n: num(agg.returnOrders), v: money(agg.returnsValue, { maximumFractionDigits: 0 }) }), ""],
  ].map(([k, v, sub, cls]) => `<div class="kpi ${cls}"><span>${t(k)}</span><strong>${v}</strong>${sub ? `<small>${sub}</small>` : ""}</div>`).join("");

  renderMonths(agg.months);
  const maxCh = agg.channels[0]?.revenue || 1;
  $("[data-channels]").innerHTML = agg.channels.map(c => `
    <div><div class="row-top"><span>${esc(c.key)}</span><span class="mono">${money(c.revenue, { maximumFractionDigits: 0 })} · ${pct(c.revenue / agg.revenue)}</span></div>
    <div class="hbar" style="width:${(c.revenue / maxCh) * 100}%"></div></div>`).join("");
  const top = agg.products.slice(0, 6), maxP = top[0]?.revenue || 1;
  $("[data-products]").innerHTML = `<table class="top"><thead><tr><th>${t("th.product")}</th><th class="num">${t("th.qty")}</th><th class="num">${t("th.revenue")}</th></tr></thead><tbody>${
    top.map(p => `<tr><td>${esc(p.key)}<span class="ibar" style="width:${(p.revenue / maxP) * 100}%"></span></td><td class="num mono">${num(p.qty)}</td><td class="num mono">${money(p.revenue, { maximumFractionDigits: 0 })}</td></tr>`).join("")
  }</tbody></table>`;

  const f = res.fixes, rejectedOther = res.rejected.filter(r => r.reason !== "cancelled" && r.reason !== "duplicate").length;
  const items = [["dateFormats", f.dateFormats], ["decimalComma", f.decimalComma], ["currencyText", f.currencyText], ["trimmed", f.trimmed], ["duplicates", f.duplicates], ["cancelled", f.cancelled], ["emptyRows", f.emptyRows]]
    .filter(([, n]) => n > 0).map(([k, n]) => `<li><i class="ph ph-check-circle" aria-hidden="true"></i><span>${t("fix." + k)}</span><span class="mono">${num(n)}</span></li>`);
  if (rejectedOther) items.push(`<li class="warn"><i class="ph ph-warning" aria-hidden="true"></i><span>${t("fix.rejected")}</span><span class="mono">${num(rejectedOther)}</span></li>`);
  $("[data-fixes]").innerHTML = items.join("") || `<li><i class="ph ph-check-circle" aria-hidden="true"></i><span>${t("fix.none")}</span><span></span></li>`;

  current.wb = buildWorkbook(current);
  renderPreview();
}

function renderMonths(months) {
  const W = 640, H = 330, pad = 28, gap = 18, n = months.length;
  const max = Math.max(...months.map(m => m.revenue), 1);
  const bw = (W - gap * (n - 1)) / n;
  const bars = months.map((m, i) => {
    const h = Math.max(2, (m.revenue / max) * (H - pad * 2)), x = i * (bw + gap), y = H - pad - h;
    return `<g><rect class="bar${i === n - 1 ? " last" : ""}" x="${x}" y="${y}" width="${bw}" height="${h}" rx="6" style="animation-delay:${i * 60}ms"><title>${monthName(m.key)}: ${money(m.revenue)}</title></rect>
      <text class="val" x="${x + bw / 2}" y="${y - 8}" text-anchor="middle">${compact(m.revenue)}</text>
      <text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${monthName(m.key)}</text></g>`;
  }).join("");
  $("[data-months]").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("chart.months")}">${bars}</svg>`;
}

/* ---------- Excel workbook ---------- */
const ZL = '#,##0.00 "zł"', PCT = "0.0%";
const C = { accent: "FF0F7A55", accentSoft: "FFE2F1EA", ink: "FF111418", muted: "FF5A6170", line: "FFE1E4EA", white: "FFFFFFFF", bad: "FFB42318" };
const q = s => `"${String(s).replace(/"/g, '""')}"`;            // string literal inside a formula
const ref = name => `'${name.replace(/'/g, "''")}'!`;            // sheet reference

function buildWorkbook({ res, agg, name }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "CSV → Excel"; wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;
  const S = { sum: t("x.sheet.summary"), data: t("x.sheet.data"), rej: t("x.sheet.rejected") };
  const OK = t("x.s.ok"), RET = t("x.s.returned");
  const ws = wb.addWorksheet(S.sum, { views: [{ showGridLines: false }] });
  const wd = wb.addWorksheet(S.data, { views: [{ state: "frozen", ySplit: 1 }] });
  const wr = wb.addWorksheet(S.rej, { views: [{ state: "frozen", ySplit: 1 }] });
  const D = ref(S.data), N = Math.max(ROWS_IN_FORMULAS, res.kept.length + 2);
  const head = (row) => row.eachCell(c => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.accent } }; c.font = { bold: true, color: { argb: C.white } }; c.alignment = { vertical: "middle" }; });

  /* data sheet */
  wd.columns = [
    { header: t("x.c.date"), key: "date", width: 12, style: { numFmt: "yyyy-mm-dd" } },
    { header: t("x.c.order"), key: "order", width: 18 },
    { header: t("x.c.product"), key: "product", width: 34 },
    { header: t("x.c.channel"), key: "channel", width: 20 },
    { header: t("x.c.qty"), key: "qty", width: 10 },
    { header: t("x.c.price"), key: "price", width: 14, style: { numFmt: ZL } },
    { header: t("x.c.total"), key: "total", width: 14, style: { numFmt: ZL } },
    { header: t("x.c.status"), key: "status", width: 16 },
    { header: t("x.c.month"), key: "month", width: 11 },
  ];
  for (const r of res.kept) {
    const [y, m, d] = r.date.split("-").map(Number);
    wd.addRow({ date: new Date(Date.UTC(y, m - 1, d)), order: r.order, product: r.product, channel: r.channel, qty: r.qty, price: r.price, total: r.total, status: r.kind === "ok" ? OK : RET, month: r.month });
  }
  head(wd.getRow(1)); wd.getRow(1).height = 22;
  wd.autoFilter = { from: "A1", to: "I1" };
  wd.addConditionalFormatting({ ref: `H2:H${res.kept.length + 1}`, rules: [{ type: "containsText", operator: "containsText", text: RET, priority: 1, style: { font: { color: { argb: C.bad } } } }] });

  /* rejected sheet */
  wr.columns = [{ header: t("x.r.line"), key: "line", width: 14 }, { header: t("x.r.reason"), key: "reason", width: 30 }, { header: t("x.r.raw"), key: "raw", width: 110 }];
  for (const r of res.rejected) wr.addRow({ line: r.line, reason: t("x.reason." + r.reason), raw: r.raw });
  head(wr.getRow(1));
  wr.autoFilter = { from: "A1", to: "C1" };

  /* summary sheet: formulas, with results filled in so viewers that don't recalc still show numbers */
  ws.columns = [{ width: 38 }, { width: 18 }, { width: 15 }, { width: 15 }];
  const uniq = status => `SUMPRODUCT((${D}$H$2:$H$${N}=${q(status)})/COUNTIFS(${D}$B$2:$B$${N},${D}$B$2:$B$${N}&"",${D}$H$2:$H$${N},${D}$H$2:$H$${N}&""))`;
  const put = (addr, value, fmt, font) => { const c = ws.getCell(addr); c.value = value; if (fmt) c.numFmt = fmt; if (font) c.font = font; return c; };
  const section = (row, label) => { put(`A${row}`, label, null, { bold: true, size: 13, color: { argb: C.accent } }); ws.getRow(row).height = 22; };
  const tableHead = (row, labels) => { labels.forEach((l, i) => { ws.getRow(row).getCell(i + 1).value = l; ws.getRow(row).getCell(i + 1).alignment = { horizontal: i ? "right" : "left" }; }); head(ws.getRow(row)); };

  put("A1", t("x.title"), null, { bold: true, size: 20, color: { argb: C.ink } }); ws.getRow(1).height = 30;
  put("A2", t("x.period", { from: agg.from, to: agg.to }), null, { color: { argb: C.muted } });
  put("A3", t("x.source", { name }), null, { color: { argb: C.muted } });
  put("A4", t("x.note", { sheet: S.data }), null, { italic: true, color: { argb: C.muted } });

  section(6, t("x.kpi"));
  const kpis = [
    [t("kpi.revenue"), { formula: `SUMIFS(${D}G:G,${D}H:H,${q(OK)})`, result: agg.revenue }, ZL],
    [t("kpi.orders"), { formula: uniq(OK), result: agg.orders }, "0"],
    [t("kpi.aov"), { formula: "IF(B8=0,0,B7/B8)", result: agg.aov }, ZL],
    [t("x.returnsValue"), { formula: `SUMIFS(${D}G:G,${D}H:H,${q(RET)})`, result: agg.returnsValue }, ZL],
    [t("x.returnRate"), { formula: `IFERROR(${uniq(RET)}/(B8+${uniq(RET)}),0)`, result: agg.returnRate }, PCT],
  ];
  kpis.forEach(([label, val, fmt], i) => {
    const r = 7 + i;
    put(`A${r}`, label);
    put(`B${r}`, val, fmt, { bold: true, size: 12 }).alignment = { horizontal: "right" };
    ws.getRow(r).getCell(1).border = ws.getRow(r).getCell(2).border = { bottom: { style: "thin", color: { argb: C.line } } };
  });

  let row = 13;
  section(row++, t("x.byMonth"));
  tableHead(row++, [t("x.month"), t("x.revenue"), t("x.orders"), t("x.change")]);
  const mStart = row;
  agg.months.forEach((m, i) => {
    const prev = agg.months[i - 1];
    put(`A${row}`, m.key);
    // SUMPRODUCT with "=" compares text exactly; SUMIFS could read "2026-06" as a date
    put(`B${row}`, { formula: `SUMPRODUCT((${D}$I$2:$I$${N}=$A${row})*(${D}$H$2:$H$${N}=${q(OK)})*${D}$G$2:$G$${N})`, result: m.revenue }, ZL);
    put(`C${row}`, { formula: `SUMPRODUCT((${D}$I$2:$I$${N}=$A${row})*(${D}$H$2:$H$${N}=${q(OK)})/COUNTIFS(${D}$B$2:$B$${N},${D}$B$2:$B$${N}&"",${D}$H$2:$H$${N},${D}$H$2:$H$${N}&""))`, result: m.orders }, "0");
    if (prev) put(`D${row}`, { formula: `IF(B${row - 1}=0,"",B${row}/B${row - 1}-1)`, result: prev.revenue ? m.revenue / prev.revenue - 1 : "" }, PCT);
    row++;
  });
  const mEnd = row - 1;
  ws.addConditionalFormatting({ ref: `B${mStart}:B${mEnd}`, rules: [{ type: "dataBar", priority: 2, cfvo: [{ type: "num", value: 0 }, { type: "max" }], color: { argb: "FF5FBF95" }, gradient: false }] });
  ws.addConditionalFormatting({ ref: `D${mStart}:D${mEnd}`, rules: [
    { type: "cellIs", operator: "greaterThan", formulae: [0], priority: 3, style: { font: { color: { argb: C.accent }, bold: true } } },
    { type: "cellIs", operator: "lessThan", formulae: [0], priority: 4, style: { font: { color: { argb: C.bad }, bold: true } } },
  ] });

  row++;
  section(row++, t("x.byChannel"));
  tableHead(row++, [t("x.channel"), t("x.revenue"), t("x.share")]);
  const cStart = row;
  for (const c of agg.channels) {
    put(`A${row}`, c.key);
    put(`B${row}`, { formula: `SUMIFS(${D}$G:$G,${D}$D:$D,$A${row},${D}$H:$H,${q(OK)})`, result: c.revenue }, ZL);
    put(`C${row}`, { formula: `IF($B$7=0,0,B${row}/$B$7)`, result: c.revenue / agg.revenue }, PCT);
    row++;
  }
  ws.addConditionalFormatting({ ref: `C${cStart}:C${row - 1}`, rules: [{ type: "dataBar", priority: 5, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 1 }], color: { argb: "FF5FBF95" }, gradient: false }] });

  row++;
  section(row++, t("x.top"));
  tableHead(row++, [t("x.product"), t("x.qty"), t("x.revenue")]);
  // shortcut: SUMIFS treats * and ? in product names as wildcards; fine for normal catalogue names, escape with ~ if a client's names use them
  for (const p of agg.products.slice(0, 10)) {
    put(`A${row}`, p.product ?? p.key);
    put(`B${row}`, { formula: `SUMIFS(${D}$E:$E,${D}$C:$C,$A${row},${D}$H:$H,${q(OK)})`, result: p.qty }, "0");
    put(`C${row}`, { formula: `SUMIFS(${D}$G:$G,${D}$C:$C,$A${row},${D}$H:$H,${q(OK)})`, result: p.revenue }, ZL);
    row++;
  }
  return wb;
}

/* preview: render cells straight from the generated workbook */
function cellText(cell) {
  let v = cell.value;
  if (v && typeof v === "object" && "formula" in v) v = v.result;
  if (v === null || v === undefined || v === "") return { text: "", num: false };
  const fmt = cell.numFmt || "";
  if (v instanceof Date) return { text: v.toISOString().slice(0, 10), num: true };
  if (typeof v === "number") {
    // useGrouping "always" mirrors Excel's #,##0 (Polish locale skips the space in 4-digit numbers)
    if (fmt.includes("zł")) return { text: new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" }).format(v) + " zł", num: true };
    if (fmt.includes("%")) return { text: new Intl.NumberFormat("pl-PL", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v), num: true, sign: Math.sign(v) };
    return { text: new Intl.NumberFormat("pl-PL", { useGrouping: "always" }).format(v), num: true };
  }
  return { text: String(v), num: false };
}
function renderPreview() {
  const sheets = current.wb.worksheets;
  activeSheet = Math.min(activeSheet, sheets.length - 1);
  $("[data-tabs]").innerHTML = sheets.map((s, i) => `<button type="button" role="tab" aria-selected="${i === activeSheet}" data-sheet="${i}">${esc(s.name)}</button>`).join("");
  $("[data-sheet-name]").textContent = `${t("x.filename")}_${current.agg.from}_${current.agg.to}.xlsx`;
  const ws = sheets[activeSheet];
  const maxRow = Math.min(ws.rowCount, activeSheet === 0 ? ws.rowCount : 40), maxCol = Math.min(ws.columnCount, 9);
  const letters = Array.from({ length: maxCol }, (_, i) => String.fromCharCode(65 + i));
  let html = `<table class="xls"><thead><tr><th></th>${letters.map(l => `<th>${l}</th>`).join("")}</tr></thead><tbody>`;
  for (let r = 1; r <= maxRow; r++) {
    const row = ws.getRow(r);
    html += `<tr><th>${r}</th>`;
    for (let c = 1; c <= maxCol; c++) {
      const cell = row.getCell(c), { text, num, sign } = cellText(cell);
      const isFormula = cell.value && typeof cell.value === "object" && "formula" in cell.value;
      const fill = cell.fill?.fgColor?.argb === C.accent;
      const cls = [num && "n", fill && "h", isFormula && "f", cell.font?.size >= 20 && "t", cell.font?.size === 13 && "s", sign > 0 && "pos", sign < 0 && "neg"].filter(Boolean).join(" ");
      const fx = isFormula ? "=" + cell.value.formula : (cell.value instanceof Date ? text : text);
      html += `<td class="${cls}" data-fx="${esc(fx)}" data-addr="${letters[c - 1]}${r}" title="${esc(text)}">${esc(text)}</td>`;
    }
    html += "</tr>";
  }
  $("[data-grid]").innerHTML = html + "</tbody></table>";
  $("[data-fx]").textContent = "";
  const firstFormula = $("td.f", $("[data-grid]"));
  if (firstFormula) selectCell(firstFormula);
}
function selectCell(td) {
  $$("td.sel", $("[data-grid]")).forEach(x => x.classList.remove("sel"));
  td.classList.add("sel");
  $("[data-fx]").textContent = `${td.dataset.addr}  ${td.dataset.fx}`;
}
$("[data-grid]").addEventListener("click", e => { const td = e.target.closest("td"); if (td) selectCell(td); });
$("[data-tabs]").addEventListener("click", e => { const b = e.target.closest("[data-sheet]"); if (b) { activeSheet = +b.dataset.sheet; renderPreview(); } });
$("[data-tabs]").addEventListener("keydown", e => {
  if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  const n = current.wb.worksheets.length;
  activeSheet = (activeSheet + (e.key === "ArrowRight" ? 1 : n - 1)) % n;
  renderPreview(); $(`[data-sheet="${activeSheet}"]`).focus();
});

/* download */
function download(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("[data-download]").addEventListener("click", async e => {
  const btn = e.currentTarget, label = $("span", btn);
  btn.disabled = true; label.textContent = t("res.building");
  try {
    const buf = await current.wb.xlsx.writeBuffer();
    download(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${t("x.filename")}_${current.agg.from}_${current.agg.to}.xlsx`);
  } catch (err) { console.error(err); showError(t("err.read")); }
  finally { btn.disabled = false; label.textContent = t("res.download"); }
});

/* before / after: real lines of the sample export, judged with the same Core functions as the report */
const SAMPLE_ROWS = Core.parseCSV(Core.makeSample()).rows;
const SAMPLE_RES = Core.clean(SAMPLE_ROWS);
function renderBeforeAfter() {
  const rows = SAMPLE_ROWS, H = rows[0];
  const [D, P, Q, T, S] = ["Data zamówienia", "Produkt", "Ilość", "Wartość", "Status"].map(n => H.indexOf(n));
  const isDup = i => i > 1 && rows[i][D] && rows[i].join("\u0001") === rows[i - 1].join("\u0001");
  const wanted = [
    r => /^\d{2}\.\d{2}\.\d{4}$/.test(r[D]) && /zł/.test(r[T]),
    r => r[D].includes("/"),
    r => r[P] !== r[P].trim(),
    (r, i) => isDup(i),
    r => Core.statusKind(r[S]) === "cancelled",
    r => r[D] && !Core.parseDate(r[D]),
  ];
  const used = new Set();
  for (const test of wanted) {
    const i = rows.findIndex((r, j) => j > 0 && !used.has(j) && r.length > S && test(r, j));
    if (i > 0) used.add(i);
  }
  const picked = [...used].sort((a, b) => a - b);
  let problems = 0;
  const mark = (txt, bad) => (bad ? (problems++, `<mark>${esc(txt)}</mark>`) : esc(txt));
  const rawLines = picked.map(i => {
    const r = rows[i];
    if (isDup(i)) { problems++; return `<mark>${esc([r[D], r[P], r[Q], r[T], r[S]].join(";"))}</mark>`; }
    const padded = r[P] !== r[P].trim();
    return [mark(r[D], !/^\d{4}-\d{2}-\d{2}$/.test(r[D])), mark(padded ? `"${r[P]}"` : r[P], padded), esc(r[Q]),
      mark(r[T], /zł|,/.test(r[T])), mark(r[S], Core.statusKind(r[S]) === "cancelled")].join(";");
  });
  $("[data-ba-raw]").innerHTML = `<span class="hdr">${esc([H[D], H[P], H[Q], H[T], H[S]].join(";"))}</span>\n` + rawLines.join("\n");
  $("[data-ba-problems]").textContent = t("ba.problems", { n: problems });
  const money2 = n => new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  const head = ["x.c.date", "x.c.product", "th.qty", "x.c.total", "x.c.status"].map((k, i) => `<th${i === 2 || i === 3 ? ' class="num"' : ""}>${t(k)}</th>`).join("");
  const body = picked.map(i => {
    const r = rows[i], date = Core.parseDate(r[D]), kind = Core.statusKind(r[S]);
    const reason = !date ? "date" : kind === "cancelled" ? "cancelled" : isDup(i) ? "duplicate" : "";
    const total = Core.parseNumber(r[T]);
    const cells = [
      [date || r[D] || "-", date && date !== r[D]],
      [r[P].trim(), r[P] !== r[P].trim()],
      [r[Q], false, "num"],
      [Number.isFinite(total) ? money2(total) : r[T], /zł|,/.test(r[T]), "num"],
      [reason ? t("x.reason." + reason) : t(kind === "returned" ? "x.s.returned" : "x.s.ok"), false],
    ];
    return `<tr${reason ? ' class="gone"' : ""}>${cells.map(([v, fixed, cls]) => `<td class="${[cls, fixed && !reason && "fixed"].filter(Boolean).join(" ")}">${esc(v)}</td>`).join("")}</tr>`;
  }).join("");
  $("[data-ba-clean]").innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
  $("[data-stat-rows]").textContent = num(rows.length - 1);
  $("[data-stat-fixes]").textContent = num(Object.values(SAMPLE_RES.fixes).reduce((a, b) => a + b, 0));
}

/* apply language */
function applyLang(code) {
  lang = code;
  try { localStorage.setItem("csvxl-lang", code); } catch {}
  document.documentElement.lang = code;
  document.title = t("meta.title");
  $('meta[name="description"]').content = t("meta.desc");
  $("#lang").value = code;
  $$("[data-i18n]").forEach(el => (el.textContent = t(el.dataset.i18n)));
  $$("[data-i18n-html]").forEach(el => (el.innerHTML = t(el.dataset.i18nHtml)));
  $$("[data-i18n-attr]").forEach(el => el.dataset.i18nAttr.split(",").forEach(p => { const [a, k] = p.split(":"); el.setAttribute(a, t(k)); }));
  errBox.hidden = true;
  renderBeforeAfter();
  renderAll();
}
$("#lang").addEventListener("change", e => applyLang(e.target.value));
$("[data-portfolio]").href = PORTFOLIO_URL;
const revealer = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); revealer.unobserve(e.target); } }), { threshold: .15 });
$$(".reveal").forEach(el => revealer.observe(el));
applyLang(lang);
