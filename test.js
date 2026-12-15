// Run: node test.js
const assert = require("assert");
const C = require("./core.js");

// numbers
for (const [raw, want] of [["49,90 zł", 49.9], ["1 299,00", 1299], ["1.299,00", 1299], ["1,299.00", 1299], ["49.90", 49.9], ["PLN 49,9", 49.9], ["1.234.567", 1234567], ["abc", NaN], ["", NaN]])
  assert.ok(Object.is(C.parseNumber(raw), want) || C.parseNumber(raw) === want, `${raw} -> ${C.parseNumber(raw)}`);

// dates
for (const [raw, want] of [["2026-03-04", "2026-03-04"], ["2026-03-04 14:22", "2026-03-04"], ["04.03.2026", "2026-03-04"], ["4.3.2026", "2026-03-04"], ["04/03/2026", "2026-03-04"], ["31.09.2026", null], ["brak daty", null], ["", null]])
  assert.strictEqual(C.parseDate(raw), want, raw);

// CSV: quotes, embedded delimiter and newline, CRLF, BOM
const p = C.parseCSV('﻿a;b\r\n"x;y";"line\nbreak"\r\n"say ""hi""";2');
assert.strictEqual(p.delimiter, ";");
assert.deepStrictEqual(p.rows, [["a", "b"], ["x;y", "line\nbreak"], ['say "hi"', "2"]]);
assert.strictEqual(C.parseCSV("a,b,c\n1,2,3").delimiter, ",");

// headers in several languages
assert.deepStrictEqual(C.mapHeaders(["Order date", "Product", "Qty", "Unit price", "Channel"]).missing, []);
assert.deepStrictEqual(C.mapHeaders(["Дата заказа", "Товар", "Количество", "Цена"]).missing, []);
assert.deepStrictEqual(C.mapHeaders(["Дата", "Назва товару", "Кількість", "Сума"]).missing, []);
assert.deepStrictEqual(C.mapHeaders(["Foo", "Bar"]).missing, ["date", "product", "price"]);

// statuses
assert.strictEqual(C.statusKind("Anulowane"), "cancelled");
assert.strictEqual(C.statusKind("Zwrot"), "returned");
assert.strictEqual(C.statusKind("Возврат"), "returned");
assert.strictEqual(C.statusKind("Zrealizowane"), "ok");

// end to end on the sample
const res = C.clean(C.parseCSV(C.makeSample()).rows);
assert.ok(!res.error);
const reasons = res.rejected.reduce((m, r) => ((m[r.reason] = (m[r.reason] || 0) + 1), m), {});
assert.ok(res.fixes.duplicates >= 4, "duplicates"); // one copy may land on a cancelled row, which is dropped first
assert.strictEqual(reasons.date, 3, "bad dates");
assert.ok(res.fixes.cancelled > 0 && res.fixes.dateFormats > 50 && res.fixes.decimalComma > 50 && res.fixes.emptyRows === 1);
const agg = C.aggregate(res.kept);
assert.strictEqual(agg.months.length, 6);
assert.ok(agg.months[5].revenue > agg.months[0].revenue, "November peak");
const manual = res.kept.filter(r => r.kind === "ok").reduce((s, r) => s + r.total, 0);
assert.ok(Math.abs(manual - agg.revenue) < 0.01);
console.log("ok", { rows: res.kept.length, rejected: reasons, fixes: res.fixes, revenue: agg.revenue, orders: agg.orders, aov: agg.aov, returnRate: agg.returnRate.toFixed(3), months: agg.months.map(m => m.key + ":" + Math.round(m.revenue)) });
