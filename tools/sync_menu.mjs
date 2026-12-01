// Daily menu sync: read the restaurant's own Foodics menu page (what any visitor sees), and rebuild
// data/menu.js with prices, sizes/options, availability per branch and a real photo for every item.
// Runs in GitHub Actions (node 20+), no packages needed.  node tools/sync_menu.mjs
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("..", import.meta.url);
const URL_MENU = "https://aleppogrills.foodics.online/menu/-201389";
const branches = JSON.parse(readFileSync(new URL("data/branches.json", ROOT), "utf8").replace(/^﻿/, ""));

const html = await (await fetch(URL_MENU, { headers: { "user-agent": "Mozilla/5.0 (menu sync for the restaurant's own site)", "accept-language": "ar" } })).text();
const m = html.match(/<script>window\.__NUXT__=([\s\S]*?)<\/script>/);
if (!m) throw new Error("menu data not found in page");
const ctx = { window: {} };
vm.runInNewContext("window.__NUXT__=" + m[1], ctx, { timeout: 5000 });
const C = ctx.window.__NUXT__.state.concept;
const cats = Object.values(C.categoryItems).map(x => x.attributes);
if (cats.length < 10) throw new Error("menu looks empty, keeping the old one");

const MODS = new Map(C.modifiers.map(x => [x.id, x.attributes]));
const GROUPS = new Map(C.modifierGroups.map(x => [x.id, x.attributes]));
const ar = o => (o && (o["ar-sa"] || o["en-us"]) || "").trim();
const STOCK = /default_category\.png/;

// pictures Foodics shows on many differently named items are stock placeholders, not the dish
const picNames = new Map();
for (const c of cats) for (const i of c.items || []) if (i["image-uri"]) {
  if (!picNames.has(i["image-uri"])) picNames.set(i["image-uri"], new Set());
  picNames.get(i["image-uri"]).add(ar(i.name));
}
const STOCK_FILE = new URL("data/stock_images.json", ROOT);
const stockList = new Set(existsSync(STOCK_FILE) ? JSON.parse(readFileSync(STOCK_FILE, "utf8").replace(/^﻿/, "")) : []);
const thumbName = u => "img/m/" + createHash("sha1").update(u).digest("hex").slice(0, 12) + ".webp";
const isStock = u => !u || STOCK.test(u) || (picNames.get(u)?.size || 0) >= 4 || stockList.has(u) || stockList.has(thumbName(u));

// a real photo of the same dish for items without their own: closest name that has a real photo
const real = [];
for (const c of cats) for (const i of c.items || []) if (!isStock(i["image-uri"])) real.push([ar(i.name), i["image-uri"], ar(c.category.name).replace(/[.\-\s]+$/, "")]);
// sizes and portions say nothing about what the dish looks like
const STOP = new Set(["صغير", "وسط", "كبير", "عائلي", "نفر", "نص", "كيلو", "ربع", "حبة", "سادة", "حار", "عادي", "مع", "و", "على", "بدون", "وجبة", "صحن", "فرط", "اضافة"]);
const words = s => new Set(s.replace(/[()\-.0-9]/g, " ").split(/\s+/).map(w => w.replace(/^ال/, "")).filter(w => w.length > 1 && !STOP.has(w) && !STOP.has("ال" + w)));
// never show chicken for meat, fish for chicken, a drink for a dish…
const KINDS = [["لحم", "غنم", "اوصال", "كباب لحم"], ["دجاج", "طاووق"], ["سمك"], ["جمبري"], ["كبدة"], ["بيبسي", "عصير", "مشروب", "ماء", "حمضيات", "رمان"], ["رز", "أرز", "ارز"]];
const kindOf = s => KINDS.findIndex(k => k.some(w => s.includes(w)));
function closestPhoto(name, cat) {
  const a = words(name), ka = kindOf(name);
  let best = null, score = 0;
  for (const [n, u, rc] of real) {
    const kb = kindOf(n);
    if (ka !== kb && ka !== -1 && kb !== -1) continue;
    const b = words(n);
    let s = 0; for (const w of a) if (b.has(w)) s++;
    const r = s / Math.max(a.size, 1) + (rc === cat ? 0.25 : 0) - ((/شاورما/.test(cat) !== /شاورما/.test(rc)) ? 0.4 : 0);
    if (r > score) { score = r; best = u; }
  }
  return score >= 0.6 ? best : "";
}

const thumb = u => {
  if (!u) return "";
  const f = "img/m/" + createHash("sha1").update(u).digest("hex").slice(0, 12) + ".webp";
  return existsSync(new URL(f, ROOT)) ? f : u;   // new dishes show from Foodics until a thumbnail is made
};

const clean = n => n.replace(/[.\-​]+\s*$/, "").trim()
  .replace("اسياخ على الصحن", "أسياخ على الصحن").replace(/^اسياخ$/, "أسياخ على الصحن")
  .replace("اطباق", "أطباق").replace(/^ارز$/, "أرز").replace("العرايس و الكبة و الصفيحة", "العرايس والكبة والصفيحة");

function options(item, loc) {
  const out = [];
  for (const g of item["modifier-groups"] || []) {
    if ((g["excluded-locations"] || []).includes(loc)) continue;
    const meta = GROUPS.get(g.id); if (!meta || !meta.enabled) continue;
    const excl = new Set([...(g["excluded-modifiers"] || []), ...(g["exclude-modifiers"] || [])]);
    const opts = (g.modifiers || []).filter(x => !(x["excluded-locations"] || []).includes(loc) && !excl.has(x.id))
      .map(x => ({ id: x.id, m: MODS.get(x.id) })).filter(x => x.m && x.m.enabled && !(x.m["excluded-locations"] || []).includes(loc))
      .map(x => ({ id: x.id, n: ar(x.m.name), p: x.m.price || 0 }));
    if (opts.length) out.push({ id: g.id, n: ar(meta.name).replace(/\s*\(.*?\)\s*$/, ""), min: g.min ?? meta.minimum ?? 0, max: g.max ?? meta.maximum ?? 1, o: opts });
  }
  return out;
}

const menus = {}, report = { zero: [], pics: 0 };
for (const b of branches) {
  const list = [];
  for (const c of [...cats].sort((x, y) => x.category.id - y.category.id)) {
    if (!c.category.enabled || (c.category["excluded-locations"] || []).includes(b.id)) continue;
    const items = [];
    for (const i of c.items || []) {
      if (!i.enabled || i["is-hidden-from-menu"] || (i["excluded-locations"] || []).includes(b.id) || (i["out-of-stock-locations"] || []).includes(b.id)) continue;
      const name = ar(i.name), opts = options(i, b.id);
      const required = opts.filter(g => g.min > 0);
      const from = required.length ? required.reduce((s, g) => s + Math.min(...g.o.map(o => o.p)), 0) : 0;
      const price = (i.price || 0) + from;
      if (!price) report.zero.push(`${b.key}: ${name}`);
      let img = isStock(i["image-uri"]) ? "" : i["image-uri"];
      if (!img) { img = closestPhoto(name, ar(c.category.name).replace(/[.\-\s]+$/, "")); if (img) report.pics++; }
      items.push({ id: i.id, n: name, d: ar(i.description), p: i.price || 0, from: required.length ? price : 0, img: thumb(img), big: img || "", opts });
    }
    if (!items.length) continue;
    let name = clean(ar(c.category.name));
    if (name.startsWith("منقوشة")) {
      const shelf = list.find(x => x.name === "المناقيش");
      if (shelf) { shelf.items.push(...items); continue; }
      name = "المناقيش";
    }
    list.push({ id: c.category.id, name, items });
  }
  menus[b.key] = list;
}

// fixes for items entered wrong in Foodics (see data/overrides.json)
const OV_FILE = new URL("data/overrides.json", ROOT);
const OV = existsSync(OV_FILE) ? JSON.parse(readFileSync(OV_FILE, "utf8").replace(/^﻿/, "")) : {};
for (const list of Object.values(menus)) {
  const byId = new Map(list.flatMap(c => c.items).map(i => [i.id, i]));
  for (const [id, fix] of Object.entries(OV)) {
    const it = byId.get(+id); if (!it) continue;
    if (fix.p != null) it.p = fix.p;
    if (fix.optsLike && byId.get(fix.optsLike)) {
      const src = byId.get(fix.optsLike).opts;
      it.opts = fix.keepGroups ? src.filter(g => fix.keepGroups.includes(g.n)) : src;
      it.from = 0;
    }
    report.zero = report.zero.filter(z => !z.endsWith(": " + it.n));
  }
}

writeFileSync(new URL("data/menu.js", ROOT), "window.SHAHBA = " + JSON.stringify({ branches, menus }) + ";");
console.log(Object.entries(menus).map(([k, v]) => `${k}: ${v.length} categories, ${v.reduce((s, c) => s + c.items.length, 0)} items`).join("\n"));
console.log("photos borrowed from the same dish:", report.pics);
console.log("still without a price:", report.zero.length, report.zero.slice(0, 20));



