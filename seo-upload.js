/* Shared SEO reader and upload panel for the Digital Pantry label tools. */
(function (root) {
  // A family name from a TrueType font's name table (full name, else family)
  function ttName(u) {
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength);
    const n = v.getUint16(4);
    let off = -1;
    for (let i = 0; i < n; i++) { const r = 12 + i * 16; if (String.fromCharCode(u[r], u[r + 1], u[r + 2], u[r + 3]) === "name") { off = v.getUint32(r + 8); break; } }
    if (off < 0) return "";
    const cnt = v.getUint16(off + 2), so = off + v.getUint16(off + 4);
    let fam = "";
    for (let i = 0; i < cnt; i++) {
      const r = off + 6 + i * 12, pid = v.getUint16(r), nid = v.getUint16(r + 6), len = v.getUint16(r + 8), o = so + v.getUint16(r + 10);
      if (nid !== 4 && nid !== 1) continue;
      let s = "";
      if (pid === 3 || pid === 0) for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(v.getUint16(o + k));
      else for (let k = 0; k < len; k++) s += String.fromCharCode(u[o + k]);
      if (nid === 4 && s) return s;
      if (!fam) fam = s;
    }
    return fam;
  }
  async function inflate(bytes) {
    const ds = new DecompressionStream("deflate");
    const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }
  // "Microsoft Print to PDF" renames every font CIDFont+F1, F2...; the real names (Lato Bold, Arial)
  // are still inside the embedded font files, so read them from the raw PDF.
  async function printedFontNames(pdf) {
    const map = {};
    try {
      if (typeof DecompressionStream === "undefined") return map;
      const raw = await pdf.getData();
      let txt = "";
      for (let i = 0; i < raw.length; i += 65536) txt += String.fromCharCode.apply(null, raw.subarray(i, i + 65536));
      // pair each descriptor's FontName with its FontFile2, whichever order they're written in
      const descs = txt.match(/\/FontDescriptor\s*<<[\s\S]*?>>/g) || [];
      for (const d of descs) {
        const fn = d.match(/\/FontName\s*\/(CIDFont\+F\d+)/), ff = d.match(/\/FontFile2\s+(\d+)\s+0\s+R/);
        if (!fn || !ff || map[fn[1]]) continue;
        const at = txt.search(new RegExp("(^|[^0-9])" + ff[1] + "\\s+0\\s+obj"));
        if (at < 0) continue;
        const s0 = txt.indexOf("stream", at), e0 = txt.indexOf("endstream", s0);
        if (s0 < 0 || e0 < 0) continue;
        let a = s0 + 6;
        if (txt[a] === "\r") a++;
        if (txt[a] === "\n") a++;
        const head = txt.slice(at, s0);
        const lm = head.match(/\/Length\s+(\d+)(?!\s+0\s+R)/);
        let end = lm ? a + +lm[1] : e0;
        while (!lm && end > a && (raw[end - 1] === 10 || raw[end - 1] === 13)) end--;
        try {
          let bytes = raw.subarray(a, end);
          if (/FlateDecode/.test(head)) bytes = await inflate(bytes);
          const nm = ttName(bytes);
          if (nm) map[fn[1]] = nm;
        } catch (e) { if (root.__fontDebug) console.log("FONTERR", fn[1], e.message); }
      }
    } catch (e) { if (root.__fontDebug) console.log('FONTERR', e); }
    return map;
  }
  async function extractRows(pdf) {
    const rows = [];
    let printed = null;
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      // loading the operator list makes pdf.js resolve the fonts so we can read their real names
      try { await page.getOperatorList(); } catch (e) {}
      const fontName = {};
      const nameOf = (id) => {
        if (id in fontName) return fontName[id];
        let n = "";
        try { const f = page.commonObjs.get(id); n = (f && (f.name || f.loadedName)) || ""; } catch (e) {}
        if (!n && tc.styles && tc.styles[id]) n = tc.styles[id].fontFamily || "";
        return (fontName[id] = n);
      };
      const buckets = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const t = it.transform;
        const y = t[5], x = t[4];
        const size = Math.round(Math.hypot(t[2], t[3]) * 10) / 10;
        let fname = nameOf(it.fontName);
        const cid = fname.match(/CIDFont\+F\d+/);
        if (cid) {
          if (!printed) printed = await printedFontNames(pdf);
          // Arial stands in for Caterease's Helvetica when the SEO is printed instead of saved
          if (printed[cid[0]]) fname = printed[cid[0]].replace(/^Arial/, "Helvetica").replace(/ Regular$/, "");
        }
        let b = buckets.find((r) => Math.abs(r.y - y) <= 3);
        if (!b) { b = { y, segs: [] }; buckets.push(b); }
        b.segs.push({ x, w: it.width || 0, s: it.str, size, font: fname });
      }
      buckets.sort((a, b) => b.y - a.y);
      for (const b of buckets) {
        b.segs.sort((a, c) => a.x - c.x);
        // join segments; a gap smaller than a fraction of the type size is kerning, not a word break ("Raviol i")
        let text = "";
        b.segs.forEach((sg, k) => {
          if (k === 0) { text = sg.s; return; }
          const prev = b.segs[k - 1];
          const gap = sg.x - (prev.x + prev.w);
          const glue = prev.w && gap < sg.size * 0.12 && /[A-Za-z]$/.test(prev.s) && /^[a-z]/.test(sg.s) ? "" : " ";
          text += glue + sg.s;
        });
        text = text.replace(/\s+/g, " ").trim();
        if (!text) continue;
        const first = b.segs[0];
        const sizes = b.segs.map((s) => s.size);
        // the first segment carries the line's role (a dish name is bold; "Flakes DF" is a regular line with bold tags)
        const bold = /bold|semibold|black|heavy/i.test(first.font);
        const lastSeg = b.segs[b.segs.length - 1];
        // label tools: x2 = where the text after "(12)" starts, x1 = right edge of the line
        rows.push({ page: p, y: b.y, x: first.x, x2: b.segs[1] ? b.segs[1].x : 0, x1: lastSeg.x + lastSeg.w, text, size: Math.max(...sizes), font: first.font, bold });
      }
    }
    return rows;
  }
  root.SEO_LINES = { extractRows, printedFontNames };
  if (typeof module !== "undefined") module.exports = root.SEO_LINES;
})(typeof window !== "undefined" ? window : globalThis);


// Parse styled SEO rows (from seo-lines.js) into the proposal data model.
// Runs in the browser and in Node (for tests).
(function (root) {
  const DIET_TOKEN = "(?:VEG|VE|VG|V|GF|DF|NF|N F)";
  const DIET_ONLY = new RegExp("^" + DIET_TOKEN + "(?:\\s*,?\\s*" + DIET_TOKEN + ")*\\s*$");
  const DIET_TAIL = new RegExp("\\s(" + DIET_TOKEN + "(?:\\s*,\\s*" + DIET_TOKEN + ")*)\\s*$");
  const SELECTLIKE = /^\(?\s*(select|choose|choice)\b/i;
  const PREP = /^(send hot|heat on site|heat lamp|assembled on site|plattered|black chafer|display under|deconstructed|two way|tasting note)/i;
  const SEASON = /^(SPRING\/SUMMER|FALL\/WINTER|SPRING|SUMMER|FALL|WINTER)\s*[:\-]\s*/;
  const LABELED = /^([A-Z][A-Z0-9 &'’\/\.\-]{2,40}?)\s*(?::|\s-)\s*(.*)$/;
  const GENERIC = new Set(["bar", "station", "stations", "display", "displays", "the", "and", "with", "chef", "attended", "carved", "seasonal", "mini", "classic", "our", "build", "your", "own", "of", "a", "in", "on"]);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const CITIES = ["St. Petersburg", "St Petersburg", "Lakewood Ranch", "Winter Park", "Winter Garden", "Lake Mary", "Lake Nona", "Altamonte Springs", "Celebration", "Kissimmee", "Orlando", "Tampa", "Sarasota", "Clearwater", "Brandon", "Riverview", "Wesley Chapel", "Lutz", "Odessa", "Largo", "Dunedin", "Palm Harbor", "Tarpon Springs", "Bradenton", "Venice", "Lakeland", "Sanford", "Oviedo", "Windermere", "Ocoee", "Apopka", "Clermont", "Daytona Beach", "Jacksonville", "St Augustine", "St. Augustine", "Ponte Vedra Beach", "Miami", "Fort Lauderdale", "Naples", "Fort Myers", "Plant City", "Apollo Beach", "Ruskin", "Seminole", "Pinellas Park", "Safety Harbor", "Oldsmar", "Land O Lakes", "Ellenton", "Palmetto", "Anna Maria", "Siesta Key", "Longboat Key", "Osprey", "Nokomis", "Gainesville", "Ocala", "The Villages", "Davenport", "Haines City", "Winter Haven", "Melbourne", "Cocoa Beach", "Titusville"];

  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const titleTime = (t) => (t || "").replace(/\s*(am|pm)$/i, (m, p) => " " + p.toUpperCase()).trim();

  function longDate(raw) {
    const m = (raw || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*-\s*([A-Za-z]+day)/);
    if (!m) return { text: raw || "", month: null };
    return { text: `${m[4]}, ${MONTHS[+m[1] - 1]} ${+m[2]}, ${m[3]}`, month: +m[1], iso: `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` };
  }

  function splitVenue(v) {
    v = clean(v);
    const i = v.indexOf(" - ");
    const name = i >= 0 ? v.slice(0, i).trim() : v;
    const addr = i >= 0 ? v.slice(i + 3).trim() : "";
    let city = "";
    const before = (addr.match(/^(.*?),\s*(?:FL|Florida)\b/i) || [, ""])[1];
    if (before) {
      const hit = CITIES.filter((c) => new RegExp("\\b" + c.replace(".", "\\.?") + "$", "i").test(before)).sort((a, b) => b.length - a.length)[0];
      if (hit) city = hit.replace(/^St /, "St. ");
      else {
        const toks = before.split(/\s+/);
        const SUF = /^(St|Street|Rd|Road|Ave|Avenue|Blvd|Dr|Drive|Way|Ln|Lane|Ct|Court|Pkwy|Parkway|Hwy|Highway|Trl|Trail|Cir|Circle|Path|Pl|Place|Ter|Loop|Run|Pass|Row|N|S|E|W|NE|NW|SE|SW)\.?$/i;
        let k = toks.length - 1;
        while (k > 0 && !SUF.test(toks[k - 1])) k--;
        city = toks.slice(k).join(" ");
      }
    }
    return { name, address: addr, city };
  }

  // ---------- rows -> structure ----------
  function isFooter(r) { return /FuturaLt/i.test(r.font) || /Puff\s?['’]?n Stuff Catering, LLC/i.test(r.text) || /^Page \d+ of \d+/i.test(r.text); }
  function isPageHeader(r) { return r.x > 380 && r.size < 10.6 && !/Lato/i.test(r.font); }
  function rowKind(r) {
    const t = r.text;
    if (isFooter(r) || isPageHeader(r) || /^SPECIAL EVENT ORDER/i.test(t)) return "skip";
    if (/^QTY\b.*MENU & INCLUSIONS/i.test(t)) return "skip";
    if (r.size < 9.3 && r.bold && DIET_ONLY.test(t)) return "tags";
    if (SELECTLIKE.test(t) && r.x > 200) return "section-select";
    if (PREP.test(t)) return "prep";
    if ((r.size >= 11.2 && r.bold && !/^\(\d+\)/.test(t)) || r.size > 20 || (r.bold && r.x > 200 && r.size >= 9.9 && !/^\(\d+\)/.test(t))) return "header";
    const q = t.match(/^\((\d+)\)\s*(.+)$/);
    if (q && r.x < 80) return "qty";
    if (SELECTLIKE.test(t)) return "item-select";
    if (r.bold && r.x > 80 && r.size >= 9.9 && !DIET_ONLY.test(t)) return "name";
    return "text";
  }

  function words(name) { return clean(name).toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !GENERIC.has(w)); }

  function stripTail(t) {
    const m = t.match(DIET_TAIL);
    if (m && m.index > 0) return { text: t.slice(0, m.index).trim(), tags: m[1].replace(/N F/g, "NF") };
    return { text: t, tags: "" };
  }

  function parseMenu(rows, ctx) {
    const sections = [];
    let sec = null, item = null, group = null, inInclusion = null, uid = 0, orHead = null, rowBreak = false;
    const newSection = (header) => { sec = { id: "s" + ++uid, header: clean(header), select: "", items: [], inclusions: [], notes: [] }; sections.push(sec); item = null; group = null; inInclusion = null; orHead = null; return sec; };
    const newItem = (name, qty) => {
      if (!sec) newSection("Menu");
      const tail = stripTail(clean(name));
      item = { id: "i" + ++uid, name: tail.text, qty: qty, desc: [], tags: tail.tags, groups: [] };
      // "OR" on the SEO: the dishes after it are alternates to the last counted dish, until the next counted dish
      if (qty != null) orHead = null; else if (orHead) item.altOf = orHead.id;
      sec.items.push(item); group = null; inInclusion = null; return item;
    };
    const addText = (t) => {
      if (inInclusion) { inInclusion.text = clean(inInclusion.text + " " + t); return; }
      if (!item) { if (sec && t.length > 2) sec.notes.push(t); return; }
      const st = stripTail(t);
      if (group) {
        const last = group.options[group.options.length - 1];
        const lab = st.text.match(LABELED);
        // a row continues the previous option when it wraps mid-phrase; an option that already ended in its diet tags is complete
        const contWord = last && !last.tags && (/^[a-z]/.test(st.text) || /[,\-&]$/.test(last.text) || (last.label && !lab && last.text) || (st.text.split(/\s+/).length <= 1 && !/^[A-Z][a-z]+ [A-Z]/.test(st.text)));
        if (last && contWord && !(lab && /[A-Z]{3}/.test(lab[1]))) { last.text = clean(last.text + " " + st.text); if (st.tags) last.tags = st.tags; return; }
        if (lab && /[A-Z]{3}/.test(lab[1]) && lab[1] === lab[1].toUpperCase()) group.options.push({ label: titleCase(lab[1]), text: lab[2], tags: st.tags, fromName: false });
        else group.options.push({ label: "", text: st.text, tags: st.tags, fromName: false });
        return;
      }
      // plain description; a season prefix means Caterease printed the chosen season only
      let txt = st.text;
      const lab = txt.match(LABELED);
      if (item.desc.length && (/^[a-z]/.test(txt) || /[,\-&]$/.test(item.desc[item.desc.length - 1].text) || (!lab && !/[A-Z]{3,}:/.test(txt)))) {
        const d = item.desc[item.desc.length - 1]; d.text = clean(d.text + (rowBreak && !/[,;:\-&.]$/.test(d.text) ? ", " : " ") + txt); if (st.tags) item.tags = item.tags || st.tags; return; // label tools: rowBreak
      }
      if (lab && /[A-Z]{3}/.test(lab[1]) && lab[1] === lab[1].toUpperCase()) item.desc.push({ label: titleCase(lab[1]), text: lab[2] });
      else item.desc.push({ label: "", text: txt });
      if (st.tags && !item.tags) item.tags = st.tags;
    };
    for (const r of rows) {
      rowBreak = !!r.brk;
      const k = rowKind(r);
      const t = clean(r.text);
      if (k === "skip" || k === "prep") continue;
      if (/^or$/i.test(t)) { if (item) { orHead = item.altOf ? sec.items.find((x) => x.id === item.altOf) : item; orHead.slot = true; } group = null; inInclusion = null; continue; }
      if (k === "header") {
        if (/inclusions?$/i.test(t) && sec) { inInclusion = { label: t, text: "" }; sec.inclusions.push(inInclusion); item = null; group = null; continue; }
        newSection(t); continue;
      }
      if (k === "section-select") { if (sec) sec.select = t.replace(/^\(|\)$/g, ""); continue; }
      if (k === "tags") {
        const tg = t.replace(/N F/g, "NF");
        if (group && group.options.length && group.options[group.options.length - 1].fromName && !group.options[group.options.length - 1].tags) group.options[group.options.length - 1].tags = tg;
        else if (item && !item.tags) item.tags = tg;
        else if (group && group.options.length) group.options[group.options.length - 1].tags = tg;
        continue;
      }
      if (k === "qty") {
        const q = t.match(/^\((\d+)\)\s*(.+)$/);
        if (/inclusions?\b/i.test(q[2])) { if (!sec) newSection("Menu"); inInclusion = { label: clean(q[2]), text: "" }; sec.inclusions.push(inInclusion); item = null; group = null; continue; }
        newItem(q[2], +q[1]); continue;
      }
      if (k === "item-select") {
        if (!item) { if (sec) sec.select = sec.select || t; continue; }
        const st = stripTail(t.replace(/^\(|\)\s*:?\s*$|\)\s*$/g, "").replace(/:\s*$/, ""));
        let label = st.text.replace(/^\(/, "").replace(/\)\s*:?$/, "").replace(/:\s*$/, "");
        // "Select Two Pastas: VEG, NF"
        const inline = label.match(/^(.*?):\s*(.*)$/);
        if (inline) label = inline[1];
        group = { label: sentenceCase(label), tags: st.tags, options: [] };
        item.groups.push(group); inInclusion = null; continue;
      }
      if (k === "name" && /^\*/.test(t)) { if (sec) sec.notes.push(t.replace(/^\*+|\*+$/g, "").trim()); continue; }
      // size / headcount lines on drop-off orders ("15 Guests", "Serves up to 20", "Feeds 10-12") are not dishes
      if ((k === "name" || k === "text" || k === "header") && /^(\(?\s*)?((serves|feeds)\s+(up\s+to\s+)?)?\d+(\s*[-\u2013]\s*\d+)?\s*(guests?|people|persons?|pax|ppl)?\s*\)?$/i.test(t) && /\d/.test(t) && /guest|people|person|pax|ppl|serves|feeds/i.test(t)) {
        // it belongs to the platter above it: print it as that dish's serving size
        if (item && !group) {
          const serves = /serves|feeds/i.test(t) ? t.replace(/^\(|\)$/g, "").trim() : "Serves " + t.replace(/^\(|\)$/g, "").trim().toLowerCase();
          item.desc.push({ label: "", text: serves.charAt(0).toUpperCase() + serves.slice(1) });
        } else { if (!sec) newSection("Menu"); sec.notes.push(t); }
        continue;
      }
      if (k === "name") {
        if (inInclusion) { inInclusion.text = clean(inInclusion.text + " " + t); continue; }
        // a bold name inside an open choice group: a sub-option if it shares a word with the parent
        if (group && item) {
          const pw = words(item.name), nw = words(t);
          if (pw.some((w) => nw.includes(w) || nw.includes(w.replace(/s$/, "")))) {
            const st = stripTail(t);
            group.options.push({ label: st.text, text: "", tags: st.tags, fromName: true }); continue;
          }
        }
        // a bold line that is really a wrapped description: lowercase start or the previous line ended mid-phrase
        if (item && !group && item.desc.length && /[,\-&]$/.test(item.desc[item.desc.length - 1].text)) { addText(t); continue; }
        newItem(t, null); continue;
      }
      // text
      if (/^\*/.test(t)) { if (sec) sec.notes.push(t.replace(/^\*+|\*+$/g, "").trim()); continue; }
      if (group && group.options.length && group.options[group.options.length - 1].fromName && !group.options[group.options.length - 1].text) {
        const st = stripTail(t); group.options[group.options.length - 1].text = st.text; if (st.tags) group.options[group.options.length - 1].tags = st.tags; continue;
      }
      if (group && group.options.length && group.options[group.options.length - 1].fromName) {
        const last = group.options[group.options.length - 1];
        if (/^[a-z]/.test(t) || /[,\-&]$/.test(last.text) || t.split(/\s+/).length <= 3) { const st = stripTail(t); last.text = clean(last.text + " " + st.text); if (st.tags) last.tags = st.tags; continue; }
      }
      addText(t);
    }
    // seasons: Caterease prints both variants inside a choice; keep the one for the event month
    const fallWinter = !ctx.month || ctx.month >= 9 || ctx.month <= 2;
    for (const s of sections) for (const it of s.items) {
      for (const g of it.groups) {
        for (const o of g.options) {
          const m = (o.label + " " + o.text).match(/^(.*?)\s*(SPRING\/SUMMER|FALL\/WINTER)\s*[:\-]\s*/i);
          if (o.text && /SPRING\/SUMMER|FALL\/WINTER/i.test(o.text)) {
            const parts = o.text.split(/(SPRING\/SUMMER|FALL\/WINTER)\s*[:\-]\s*/i).map(clean);
            // parts: [lead, "SPRING/SUMMER", text, "FALL/WINTER", text]
            let keep = "";
            for (let p = 1; p < parts.length; p += 2) if (/FALL/i.test(parts[p]) === fallWinter) keep = parts[p + 1];
            if (keep) o.text = keep;
          }
          if (/^(Spring\/summer|Fall\/winter)$/i.test(o.label)) o.season = /fall/i.test(o.label) ? "fw" : "ss";
        }
        g.options = g.options.filter((o) => !o.season || (o.season === "fw") === fallWinter);
        // "Seasonal Ravioli:" followed by its season's variant -> one option
        for (let k = g.options.length - 2; k >= 0; k--) {
          if (!g.options[k].text && g.options[k + 1].season) { g.options[k].text = g.options[k + 1].text; g.options[k].tags = g.options[k].tags || g.options[k + 1].tags; g.options.splice(k + 1, 1); }
        }
      }
      for (const d of it.desc) {
        const sm = d.text.match(SEASON);
        if (sm) d.text = d.text.slice(sm[0].length);
        if (/^(Spring\/summer|Fall\/winter|Spring|Summer|Fall|Winter)$/i.test(d.label)) d.label = "";
      }
      // unmarked options in a section with no select note and no qty marks anywhere are still items
    }
    // not client menu copy
    const DROP = /^(passionately perfecting|pns staff meals?|staff meals?|vendor meals?|cheese wheel|chocolate discs?)/i;
    const INCLUDED = /\b(artisan breads?|focaccia|zucchini loaf|dinner rolls|bread basket|preset (spa )?water|spa water|preset water)\b/i;
    for (const s of sections) {
      s.items = s.items.filter((it) => !DROP.test(it.name));
      for (const it of s.items) {
        if (INCLUDED.test(it.name)) it.included = true;
        for (const d of it.desc) d.text = d.text.replace(/[,;]\s*$/, "").replace(/\s+(assembled|skewered|plattered)$/i, "");
        // a description chunk with a label ("Key Lime: Classic Pie Crust") on a repeated generic name is a flavor
        if (it.desc[0] && it.desc[0].label && s.items.filter((x) => x.name === it.name).length > 1) it.variant = it.desc[0].label;
      }
    }
    // drop sections that are only headings (package titles with nothing under them merge into the next)
    const out = [];
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      if (!s.items.length && !s.inclusions.length) {
        const nx = sections[i + 1];
        if (nx && !/^send hot/i.test(s.header)) nx.package = nx.package || s.header;
        continue;
      }
      out.push(s);
    }
    // a heading that is really a setup note ("set up on client's countertop") yields to the package title
    const SETUP = /\b(set ?up|setup|tables?|linen|countertop|shelves|8ft|built in|use large)\b/i;
    for (const s of out) if (s.package && (/^[a-z]/.test(s.header) || SETUP.test(s.header)) && !SETUP.test(s.package)) { s.setupNote = s.header; s.header = s.package; s.package = ""; }
    for (let i = 0; i < out.length - 1; i++) {
      const s = out[i];
      if (s.items.length && s.items.every((it) => it.included) && !s.select) {
        const nx = out[i + 1];
        nx.items = s.items.concat(nx.items); nx.inclusions = s.inclusions.concat(nx.inclusions);
        out.splice(i, 1); i--;
      }
    }
    // skip crew meals
    return out.filter((s) => !/vendor meal|staff meal/i.test(s.header) && (s.items.length || s.inclusions.length));
  }

  function titleCase(s) { return clean(s).toLowerCase().replace(/(^|[\s\/\-(])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(And|Or|Of|With|A|The|In|On|To)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase()); }
  function sentenceCase(s) { s = clean(s); return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); }

  // ---------- whole document ----------
  function parse(rows) {
    const lines = rows.map((r) => r.text);
    const joined = lines.join("\n");
    const g = (re) => { const m = joined.match(re); return m ? clean(m[1]) : ""; };
    const meta = {};
    meta.event_no = g(/Event #:\s*([O0-9]+)/);
    meta.party = g(/Party Name:\s*(.+?)\s*Event Type:/) || g(/Party Name:\s*([^\n]+)/);
    if (/^Event Type:/i.test(meta.party)) meta.party = "";
    meta.client = g(/Client:\s*(.+?)(?:\n|Event Type)/);
    meta.event_type = g(/Event Type:\s*([^\n]+)/);
    meta.event_info = g(/Event Info:\s*(.+?)\s*Guests:/);
    meta.date_raw = g(/Date:\s*(\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*[A-Za-z]+day)/) || ((lines.find((l) => /\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*[A-Za-z]+day/.test(l) && !/Revised/i.test(l)) || "").match(/(\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*[A-Za-z]+day)/) || [, ""])[1];
    const d = longDate(meta.date_raw);
    meta.date = d.text; meta.month = d.month; meta.iso = d.iso;
    meta.guests = g(/Guests:\s*(\d+)/);
    meta.venue_raw = g(/Event Site Location:\s*([^\n]+)/);
    Object.assign(meta, { venue: splitVenue(meta.venue_raw) });
    meta.on_site_contact = g(/On Site Contact:\s*(.+?)\s*\(E\)/);
    meta.market = /Columbus Drive/.test(joined) ? "Tampa" : /Rio Drive/.test(joined) ? "Orlando" : /King Street/.test(joined) ? "Jacksonville" : "";
    // rep: the name row right of the page header, under SPECIAL EVENT ORDER
    // Miami SEOs print "MIAMI - Lauren Balden ( ) -": market prefix, then the rep
    const repRow = rows.find((r) => r.x > 380 && /^(?:[A-Z]{3,}(?:\s[A-Z]{3,})?\s*-\s*)?[A-Z][A-Za-z.'-]+\s+[A-Z][A-Za-z.'-]+/.test(r.text) && !/SPECIAL|Event|Revised|@|^(January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(r.text));
    const mp = repRow ? repRow.text.match(/^([A-Z]{3,}(?:\s[A-Z]{3,})?)\s*-\s*(?=[A-Z][a-z])/) : null;
    if (mp) { const mk = mp[1].charAt(0) + mp[1].slice(1).toLowerCase(); if (/^(Miami|Tampa|Orlando|Jacksonville)$/.test(mk)) meta.market = mk; }
    const repText = repRow ? repRow.text.slice(mp ? mp[0].length : 0) : "";
    const rm = repRow ? repText.match(/^(.*?)(?:\s*(\(\d{3}\)\s*\d{3}-\d{4}))?\s*(?:\(\s*\)\s*-?)?\s*$/) : null;
    meta.rep_name = rm ? clean(rm[1]) : "";
    meta.rep_phone = rm && rm[2] ? rm[2] : "";
    // timeline
    let times = [];
    const t = lines.findIndex((l) => /Departure\s+Arrival on Site\s+Event Start/i.test(l));
    if (t >= 0) times = (lines[t + 1] || "").match(/\d{1,2}:\d{2}\s*[ap]m/gi) || [];
    const keys = ["departure", "arrival", "event_start", "event_concludes", "breakdown_complete"];
    meta.timeline = {}; keys.forEach((k, i) => { if (times[i]) meta.timeline[k] = titleTime(times[i]); });

    // menu region
    const i0 = rows.findIndex((r) => /MENU & INCLUSIONS/.test(r.text));
    let i1 = rows.findIndex((r, i) => i > i0 && /^Menu & Inclusions\s*:/i.test(r.text));
    if (i1 < 0) i1 = rows.findIndex((r, i) => i > i0 && /^QTY\s*BEVERAGES|^BEVERAGES$|SERVICE PERSONNEL/.test(r.text));
    const menuRows = i0 >= 0 ? rows.slice(i0 + 1, i1 > 0 ? i1 : rows.length) : [];
    const sections = parseMenu(menuRows, { month: meta.month });

    // bar
    const bar = { extras: [], cocktails: [], type: "", hours: "", hours_text: "", spirits: [], beer: [], wine: [], inclusions: "", open: "", close: "" };
    const bl = lines.findIndex((l) => /Hour .*Full Bar|Premium Full Bar|^\(\d+\)\s*Full Bar\b|Hour .*(?:Beer\s*(?:&|and)\s*Wine|Wine\s*(?:&|and)\s*Beer)|(?:Beer\s*(?:&|and)\s*Wine|Wine\s*(?:&|and)\s*Beer) Bar/i.test(l));
    if (bl >= 0) {
      bar.type = /Full Bar/i.test(lines[bl]) ? (/Premium/i.test(lines[bl]) ? "Premium Full Bar" : "Full Bar") : "Beer & Wine Bar";
      // "Full Bar Set Up": the client brings the alcohol and we bring mixers, garnishes and service
      if (/set\s*-?\s*up/i.test(lines[bl])) bar.type += " Set Up";
      const hm = lines[bl].match(/\((\d+)\)\s*Hour.*?From\s*([\d:]+)\s*(?:[ap]\.?m\.?)?\s*-\s*([\d:]+)/i);
      if (hm) { bar.hours = +hm[1]; bar.open = hm[2]; bar.close = hm[3]; }
      else {
        // "(85) (4) Hour Full Bar" with the times on a setup line above it ("5:45PM-10:00PM")
        const h2 = lines[bl].match(/\((\d+)\)\s*Hour/i);
        if (h2) bar.hours = +h2[1];
        for (let j = bl - 1; j >= Math.max(0, bl - 6); j--) {
          const tm = lines[j].match(/^\s*(\d{1,2}(?::\d{2})?)\s*([ap])\.?m\.?\s*[-–]\s*(\d{1,2}(?::\d{2})?)\s*([ap])\.?m\.?\s*$/i);
          if (tm) { bar.open = tm[1]; bar.close = tm[3]; break; }
          if (/^QTY\b/.test(lines[j])) break;
        }
      }
      const block = [];
      for (let j = bl + 1; j < lines.length; j++) {
        const nx = lines[j];
        if (/Inclusions|Beverages\s*:|SERVICE PERSONNEL|^\(\d+\)\s/i.test(nx)) break;
        if (/Listed brands|may (?:be )?substitut|equal or/i.test(nx)) continue;
        block.push(nx);
        if (/[.]\s*$/.test(nx)) break;
      }
      const jb = clean(block.join(" ")).replace(/[.]\s*$/, "");
      const SP = /vodka|rum|gin\b|bourbon|tequila|scotch|whiske?y|cognac/i;
      const BE = /michelob|corona|jai alai|stella|budweiser|bud light|miller|heineken|modelo|ipa|lager|pilsner|(?<!ginger\s)\bale\b|ultra|\bbeer\b|yuengling|blue moon|coors/i;
      // soft drinks, juices and garnishes: a set-up bar's list, never a beer list ("Ginger Ale" is not ale)
      const MX = /\bcoke\b|sprite|tonic|club soda|ginger ale|juice|sour mix|garnish|cherries|lime|lemon|olives|napkin|soft drink|bitters|grenadine/i;
      const WI = /sauvignon|cabernet|pinot|chardonnay|prosecco|merlot|ros[eé]|blanc|noir|riesling|moscato|\bwine\b|brut|champagne|malbec|cava/i;
      const split = (s) => s.split(/,(?![^(]*\))/).map(clean).filter(Boolean);
      for (const grp of jb.split(";").map(clean).filter(Boolean)) {
        if (SP.test(grp) && !bar.spirits.length) bar.spirits = split(grp);
        else if (WI.test(grp) && !bar.wine.length) bar.wine = split(grp).flatMap((w) => w.split(/\s+&\s+/)).map(clean).filter(Boolean);
        else if (BE.test(grp) && !bar.beer.length) bar.beer = split(grp);
        else if (MX.test(grp) && !(bar.mixers || []).length) bar.mixers = split(grp);
      }
      const inc = lines.findIndex((l) => /(Full Bar|(?:Beer\s*(?:&|and)\s*Wine|Wine\s*(?:&|and)\s*Beer)( Bar)?) Inclusions/i.test(l));
      if (inc >= 0) {
        const tx = [];
        // skip the page footer and header when the inclusions run onto the next page, and stop at the closing period
        for (let j = inc + 1, n = 0; j < lines.length && n < 8; j++) {
          const r = rows[j];
          if (isFooter(r) || isPageHeader(r) || /^SPECIAL EVENT ORDER|^QTY\b|Catering, LLC|Page \d+ of \d+/i.test(lines[j])) continue;
          if (/Beverages\s*:|SERVICE PERSONNEL|Station set up|Listed brands/i.test(lines[j])) break;
          if (lines[j] === lines[j].toUpperCase() && lines[j].split(/\s+/).length > 3) break; // a setup note, not inclusions
          tx.push(lines[j]); n++;
          if (/\.\s*$/.test(lines[j])) break;
        }
        bar.inclusions = clean(tx.join(" "));
      } else {
        // no "Bar Inclusions" header: the paragraph after the brand list and the "Listed brands..." note
        let j = bl + 1, seen = false;
        for (; j < lines.length && j < bl + 12; j++) {
          if (/Beverages\s*:|SERVICE PERSONNEL|^\(\d+\)\s|^Option/i.test(lines[j])) { j = -1; break; }
          if (/equal or greater quality/i.test(lines[j])) { seen = true; j++; break; }
        }
        const tx = [];
        if (seen) for (let n = 0; j < lines.length && n < 6; j++) {
          const r = rows[j];
          if (isFooter(r) || isPageHeader(r) || /^SPECIAL EVENT ORDER|^QTY\b|Catering, LLC|Page \d+ of \d+/i.test(lines[j])) continue;
          if (/Beverages\s*:|SERVICE PERSONNEL|^\(\d+\)\s|^Option/i.test(lines[j])) break;
          tx.push(lines[j]); n++;
          if (/\.\s*$/.test(lines[j])) break;
        }
        if (tx.length && /glassware|napkin|insurance|ice\b/i.test(tx.join(" "))) bar.inclusions = clean(tx.join(" "));
      }
      // other beverage lines the bar page doesn't carry (specialty cocktails, add-ons)
      for (let j = bl + 1; j < lines.length; j++) {
        const l = lines[j];
        if (/Beverages\s*:|SERVICE PERSONNEL/i.test(l)) break;
        const q = l.match(/^\(\d+\)\s*(.+)$/);
        if (q && !/Inclusions/i.test(q[1])) {
          // a specialty cocktail is a named item with an ingredient line under it (mixed case, commas)
          const nx = lines[j + 1] || "";
          if (!/^\(\d+\)/.test(nx) && /,/.test(nx) && nx !== nx.toUpperCase() && !/Beverages\s*:/i.test(nx)) {
            let nm = clean(q[1].split(/\s+-\s+/)[0]);
            if (/[A-Z]{3}/.test(nm)) nm = titleCase(nm);
            bar.cocktails.push(nm + ": " + clean(nx).replace(/[.]\s*$/, ""));
          } else bar.extras.push(clean(q[1]));
        }
        else if (/^ADD\s+[A-Z]/.test(l) && l === l.toUpperCase()) bar.extras.push(clean(l));
      }
      // "Option to Add Signature Cocktails" / "$15.00 per cocktail", then Name / ingredients pairs:
      // kept as lines for the bar page, "# Heading | price" then "Name: ingredients"
      bar.optional = [];
      const OPT = /^Option(?:al)?\s+to\s+Add\s+(.+)$/i;
      const junk = (x) => /Catering, LLC|Page \d+ of \d+|SPECIAL EVENT ORDER|^[A-Z][a-z]+ \d{1,2}, \d{4}$|\(\d{3}\)\s*\d{3}-\d{4}/.test(x);
      for (let j = bl + 1; j < lines.length; j++) {
        if (/Beverages\s*:|SERVICE PERSONNEL/i.test(lines[j])) break;
        const om = clean(lines[j]).match(OPT);
        if (!om) continue;
        let k = j + 1, price = "";
        if (/^\$[\d,.]+/.test(clean(lines[k] || ""))) { price = clean(lines[k]); k++; }
        const items = []; let nm = null;
        for (; k < lines.length; k++) {
          const x = clean(lines[k]);
          if (OPT.test(x) || /Beverages\s*:|SERVICE PERSONNEL|^\(\d+\)\s/i.test(x)) break;
          if (!x || junk(x)) continue;
          if (nm !== null && /,|&/.test(x)) { items.push(nm + ": " + x.replace(/[.]\s*$/, "")); nm = null; }
          else { if (nm !== null) items.push(nm); nm = /[A-Z]{3}/.test(x) ? titleCase(x) : x; }
        }
        if (nm !== null) items.push(nm);
        if (items.length) bar.optional.push("# " + clean(om[1]) + (price ? " | " + price : ""), ...items);
        j = k - 1;
      }
      // "Option to Upgrade to Full Bar" / "additional $6.00 per guest", then the full bar's own brand list and inclusions:
      // list what the upgrade adds over the booked bar
      const UPG = /^Option(?:al)?\s+to\s+Upgrade\s+(?:to\s+)?(.+)$/i;
      for (let j = bl + 1; j < lines.length; j++) {
        if (/Beverages\s*:|SERVICE PERSONNEL/i.test(lines[j])) break;
        const um = clean(lines[j]).match(UPG);
        if (!um) continue;
        let k = j + 1, price = "";
        if (/^(?:additional\s+|add\s+)?\$[\d,.]+/i.test(clean(lines[k] || ""))) { price = clean(lines[k]).replace(/^./, (c) => c.toUpperCase()); k++; }
        const tx = [];
        for (; k < lines.length; k++) {
          const x = clean(lines[k]);
          if (OPT.test(x) || UPG.test(x) || /Beverages\s*:|SERVICE PERSONNEL/i.test(x)) break;
          if (!x || junk(x) || /Listed brands|may (?:be )?substitut|equal or greater/i.test(x)) continue;
          if (/\bFrom\s+\d|^\(\d+\)/i.test(x) && !tx.length) continue; // "Full Bar From 6:30PM - 7:30PM"
          tx.push(x);
        }
        const all = clean(tx.join(" "));
        const cut = all.indexOf(".");
        const brands = (cut > 0 ? all.slice(0, cut) : all).split(";").flatMap((g) => g.split(/,(?![^(]*\))/)).flatMap((w) => /sauvignon|cabernet|pinot|chardonnay/i.test(w) ? w.split(/\s+&\s+/) : [w]).map(clean).filter(Boolean);
        const have = [].concat(bar.spirits, bar.wine, bar.beer).map((x) => x.toLowerCase());
        const adds = brands.filter((x) => !have.includes(x.toLowerCase()));
        const incHave = (bar.inclusions || lines.slice(bl, j).join(" ")).toLowerCase();
        const incAdds = (cut > 0 ? all.slice(cut + 1) : "").split(/,|\band\b/).map((x) => clean(x).replace(/[.]$/, "")).filter((x) => x && x.length < 30 && !incHave.includes(x.toLowerCase()));
        const items = adds.slice();
        if (incAdds.length) items.push("Plus " + incAdds.join(", "));
        if (items.length) bar.optional.push("# Upgrade to " + clean(um[1]) + (price ? " | " + price : ""), ...items);
        j = k - 1;
      }
    }
    // beverages without a bar (coffee, iced coffee, a signature mocktail): read them as their own menu section
    if (bl < 0) {
      const b0 = rows.findIndex((r) => /^QTY\s*BEVERAGES/.test(r.text));
      const b1 = rows.findIndex((r, i) => i > b0 && /^Beverages\s*:/i.test(r.text));
      if (b0 >= 0) {
        const br = [], notes = [];
        let recipe = false;
        for (const r of rows.slice(b0 + 1, b1 > 0 ? b1 : rows.length)) {
          if (/^\(\d+\)/.test(r.text) && r.x < 80) recipe = false;
          // the bartender's recipe (ingredients, steps) stays on the SEO
          if (/Italic/i.test(r.font || "") && /^(Ingredients|Instructions|Recipe|Directions)\s*:?$/i.test(clean(r.text))) { recipe = true; continue; }
          if (recipe) continue;
          // a bold italic line under a drink is a serving note ("Serve in Mojito Glass"); keep it as its own line
          if (r.bold && /Italic/i.test(r.font || "") && r.x > 80) { notes.push(clean(r.text)); br.push(Object.assign({}, r, { bold: false })); continue; }
          br.push(r);
        }
        const bs = parseMenu(br, { month: meta.month });
        // parseMenu numbers dishes from i1 again; give these their own ids so they never collide with the menu's
        // (a shared id sent a photo picked for Iced Coffee Bar to the first breakfast dish)
        for (const sct of bs) for (const it of sct.items) it.id = "bev-" + it.id;
        for (const sct of bs) for (const it of sct.items) for (let k = 0; k < it.desc.length; k++) {
          for (const n of notes) {
            const d = it.desc[k], at = d.text.indexOf(n);
            if (at < 0) continue;
            const before = clean(d.text.slice(0, at)), after = clean(d.text.slice(at + n.length));
            const parts = [before ? { label: d.label, text: before } : null, { label: "", text: n, em: true }, after ? { label: "", text: after } : null].filter(Boolean);
            it.desc.splice(k, 1, ...parts); k += parts.length - 1; break;
          }
        }
        for (const sct of bs) { sct.beverage = true; if (sct.header === "Menu") sct.header = "Beverages"; }
        sections.push(...bs);
      }
    }
    // facility rental (venue fee billed through us): "Window of Wonder : $5,000", a plain note line under each
    const facility = [];
    const f0 = rows.findIndex((r) => clean(r.text) === "FACILITY RENTAL");
    if (f0 >= 0) for (const r of rows.slice(f0 + 1)) {
      const t = clean(r.text);
      if (/^Facility Total\s*:/i.test(t) || /^(TIMELINE|QTY\b)/.test(t)) break;
      if (isFooter(r) || isPageHeader(r)) continue;
      const fm = t.match(/^(.+?)\s*:\s*(\$.+)$/);
      if (fm && r.bold) facility.push({ name: clean(fm[1]), price: clean(fm[2]), notes: [] });
      else if (facility.length) facility[facility.length - 1].notes.push(t);
    }
    // staff
    const staff = {};
    for (const l of lines) {
      const mm = l.match(/(?:[TO]-SVC)\s+(.+?)\s*(?:Prem\s*)?(\d+)\s*$/i);
      if (mm) { const role = mm[1].toLowerCase().replace(/prem/g, "").trim(); staff[role] = (staff[role] || 0) + +mm[2]; }
    }
    // rentals / equipment
    const rentals = [], rentalItems = [], addServices = [];
    const e0 = rows.findIndex((r) => clean(r.text) === "EQUIPMENT");
    const a0 = rows.findIndex((r) => clean(r.text) === "ADDITIONAL SERVICES");
    const e1 = rows.findIndex((r) => clean(r.text) === "INVESTMENT BREAKDOWN");
    const scan = (from, to, inAdd) => {
      let cur = null;
      for (const r of rows.slice(from + 1, to > from ? to : rows.length)) {
        if (isFooter(r) || isPageHeader(r) || /Total\s*:|^ADDITIONAL SERVICES$|^SPECIAL EVENT|^QTY/i.test(r.text)) continue;
        const t = clean(r.text);
        rentals.push(t);
        // a bold line is the rental itself ("Natural Wood Folded Chair 40 $4.00 $160.00"); the plain lines under it say where it goes
        const pm = t.match(/^(.+?)\s+(\d+)\s+\$[\d,]+\.\d{2}\s+\$[\d,]+\.\d{2}$/);
        if (r.bold && pm) {
          cur = { name: clean(pm[1]), qty: +pm[2], parts: [] };
          (inAdd ? addServices : rentalItems).push(cur);
        } else if (cur && inAdd) cur.parts.push(t);
      }
    };
    if (e0 >= 0) scan(e0, a0 > e0 ? a0 : e1, false);
    if (a0 >= 0) scan(a0, e1, true);
    // investment
    const investment = [];
    const v0 = lines.findIndex((l) => l.trim() === "INVESTMENT BREAKDOWN"), v1 = lines.findIndex((l, i) => i > v0 && /PAYMENT TERMS/.test(l));
    for (let li = 0; li < lines.length; li++) {
      const l = lines[li];
      // any other line shown in parentheses inside the breakdown is a credit ("Summer Wedding Savvy ($681.25)")
      if (v0 >= 0 && li > v0 && (v1 < 0 || li < v1)) {
        const cr = l.match(/^([A-Z][A-Za-z0-9 '&\-]{2,40}?)\s+\(\$([\d,]+\.\d{2})\)$/);
        if (cr && !/^(Subtotal|Production Fee|Sales Tax|Grand Total|Minus Deposit|Balance Due)$/.test(cr[1]) && !investment.some((r) => r.label === cr[1])) { investment.push({ label: cr[1].trim(), amount: cr[2], credit: true }); continue; }
      }
      const mm = l.match(/^(Facility Rental|Menu & Inclusions|Beverages|Service Personnel|Equipment|Additional Services|Booking Incentive|Discount|[A-Z][A-Za-z ]{2,30}(?:Incentive|Discount|Credit))\s+(\(?)\$([\d,]+\.\d{2})\)?$/);
      if (mm) investment.push({ label: mm[1], amount: mm[3], credit: mm[2] === "(" });
      const tt = l.match(/^(Subtotal|Production Fee|Sales Tax|Grand Total|Minus Deposit|Balance Due)\s+\(?\$([\d,]+\.\d{2})\)?$/);
      if (tt) investment.push({ label: tt[1], amount: tt[2], credit: false, total: true });
    }
    return { meta, sections, bar, staff, rentals, rentalItems, addServices, facility, investment };
  }

  root.SEO_PARSE = { parse, splitVenue, longDate };
  if (typeof module !== "undefined") module.exports = root.SEO_PARSE;
})(typeof window !== "undefined" ? window : globalThis);

/* ═══════════════════════════════════════════════════════════════════════
   SEO_UPLOAD: the "drop the SEO here" panel shared by the label tools.
   Everything above is the SEO reader from proposal-builder.html (Dec 2026)
   with three changes, each marked "label tools". Nothing leaves the browser.
   SEO_UPLOAD.mount(el, { dark, noun, counts, onItems(items, events), extra })
   item: { name, desc, tags:"VEG, GF", contains:"Milk, Wheat", qty, section, count }
   ═══════════════════════════════════════════════════════════════════════ */
(function (root) {
  const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const TAG = "(?:VEGAN|VEG|VE|VG|V|GF|DF|NF|N F|SF|EF)";
  const TAGS_ONLY = new RegExp("^(?:allergens?|dietary)?\\s*:?\\s*(" + TAG + "(?:\\s*[,/|]?\\s*" + TAG + ")*)\\s*[,.]?\\s*$", "i");
  const ALLERGEN = /\b(nuts?|peanuts?|almonds?|pecans?|walnuts?|cashews?|pistachios?|hazelnuts?|fish|bonito|anchov\w*|shellfish|shrimp|crab|krab|lobster|eggs?|dairy|milk|cheese|soy|sesame|gluten|wheat|vegan|vegetarian|allerg\w*|contains)\b/i;

  let pdfReady = null;
  function loadPdfJs() {
    if (root.pdfjsLib) { root.pdfjsLib.GlobalWorkerOptions.workerSrc = root.pdfjsLib.GlobalWorkerOptions.workerSrc || PDFJS + "pdf.worker.min.js"; return Promise.resolve(); }
    return pdfReady || (pdfReady = new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = PDFJS + "pdf.min.js";
      s.onload = () => { root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js"; ok(); };
      s.onerror = () => { pdfReady = null; no(new Error("The PDF reader didn't load. Check your connection and try again.")); };
      document.head.appendChild(s);
    }));
  }

  // ---------- tidy the rows before they are parsed ----------
  function prep(rows) {
    const alerts = [], out = [];
    const m0 = rows.findIndex((r) => /MENU & INCLUSIONS/.test(r.text));
    const junk = (r) => /FuturaLt/i.test(r.font) || /Stuff Catering, LLC|^Page \d+ of \d+|^SPECIAL EVENT ORDER/i.test(r.text) || (r.x > 380 && r.size < 10.6 && !/Lato/i.test(r.font)) || /^QTY\b/.test(r.text);
    // how far right a wrapped line reaches, so a short line can be told apart from a wrapped one
    const right = Math.max(0, ...rows.slice(Math.max(m0, 0)).filter((r) => r.x > 70 && r.x < 130 && !junk(r)).map((r) => r.x1));
    let inNotes = false, ended = false, prev = null, dropping = false;
    rows.forEach((r0, i) => {
      if (m0 < 0 || i <= m0) { out.push(r0); return; }
      const r = Object.assign({}, r0);
      let t = clean(r.text);
      if (/^(ADDITIONAL SERVICES|SERVICE PERSONNEL|EQUIPMENT$|INVESTMENT BREAKDOWN|FACILITY RENTAL|PAYMENT TERMS)/.test(t)) ended = true;
      if (/^QTY\s+[A-Z]/.test(t)) ended = false;
      if (ended) { if (!/^(SERVICE PERSONNEL|Menu & Inclusions\s*:)/i.test(t)) return; out.push(r); return; }
      if (junk(r)) { out.push(r); return; }
      // a number in the QTY column with a centered title is a heading, not a dish ("(6)   Vendor Meal - 6:10 PM")
      if (/^\(\d+\)\s*\S/.test(t) && r.x2 > 190) { t = t.replace(/^\(\d+\)\s*/, ""); r.text = t; r.x = r.x2; r.bold = true; r.size = Math.max(r.size, 11.5); }
      else if (/\S\s*\(\d+\)$/.test(t) && r.x < 80 && !/^\(/.test(t)) return; // "Wholesale - On Site - Pick Up (10)": the sub-event line
      if (/^notes?\s*:/i.test(t)) { inNotes = true; return; }
      if (inNotes) { if (/^\(\d+\)/.test(t) || (r.bold && r.size >= 11.2)) inNotes = false; else return; }
      if (/^allerg(y|ies)\b.*:|\ballergy information\b/i.test(t) && !TAGS_ONLY.test(t)) { alerts.push(t); return; }
      if (/^(shelf ?life|container|packaging|label)\s*:/i.test(t)) { dropping = true; return; }
      if (dropping && /^\+/.test(t)) return;
      dropping = false;
      const tg = t.match(TAGS_ONLY);
      if (tg && (/^allergens?/i.test(t) || tg[1] === tg[1].toUpperCase())) { r.text = tg[1].toUpperCase().replace(/N F/g, "NF").replace(/\s*[,/|]\s*|\s+/g, ", "); r.bold = true; r.size = 9; out.push(r); prev = r; r.tagRow = true; return; }
      const c = t.match(/^(?:allergens?|contains)\s*:\s*(?:contains\s*:?\s*)?(.+)$/i);
      if (c) { r.text = "CONTAINS: " + c[1]; r.brk = true; r.bold = false; out.push(r); prev = r; return; }
      const w1 = (t.split(" ")[0] || "").length * r.size * 0.5;
      r.brk = !!(prev && prev.tagRow) || !!(prev && prev.x < 130 && right && prev.x1 + w1 + 40 < right);
      out.push(r); prev = r;
    });
    return { rows: out, alerts };
  }

  // ---------- one dish, ready for a label ----------
  const KITCHEN = /^(please\b|send\b|deliver\b|do not\b|no charge|chef'?s choice|keep (hot|cold)\b|cook\b|plate\b|set ?up\b|tbd\b)/i;
  const OFF = /\b(preset|spa|bottled|iced?) water\b|^bar set ?up|\bbar\b.*\bset ?up\b|staff meal|vendor meal|crew meal/i;
  const MEAT = /\b(chicken|beef|pork|ham|bacon|turkey|salami|pepperoni|prosciutto|sausage|chorizo|lamb|veal|duck|steak|brisket|short rib|salmon|tuna|ahi|shrimp|crab|krab|lobster|cod|grouper|anchov\w*|fish|bonito|meatballs?)\b/i;
  const PLANT = /\b(vegan|vegetarian|plant[- ]based|meatless|impossible|beyond|mock|faux|tofu)\b/i;
  const DAIRY = /\b(cheese|cheddar|parmesan|mozzarella|feta|brie|ricotta|provolone|manchego|romano|gouda|bleu|gruyere|mascarpone|butter|buttercream|cream|yogurt|milk|queso|b[eé]chamel|tzatziki|alfredo)\b/i;
  const NUTS = /\b(peanuts?|almonds?|pecans?|walnuts?|cashews?|pistachios?|hazelnuts?|macadamias?|praline|marzipan|frangipane|nutella|pralines)\b/i;
  const WHEAT = /\b(flatbreads?|brioche|ciabatta|focaccia|foccacia|crostinis?|croutons?|baguette|sourdough|naan|pita|flour tortillas?|panko|puff pastry|phyllo|croissants?|couscous|orzo|farro|toast points?|graham)\b/i;
  function tagChecks(name, desc, tags) {
    const t = tags.split(/,\s*/), all = name + " " + desc, out = [];
    const has = (re) => (all.match(re) || [])[0];
    const vegan = t.includes("V") || t.includes("VG") || t.includes("VE") || t.includes("VEGAN");
    let w;
    if ((vegan || t.includes("VEG")) && !PLANT.test(all) && (w = has(MEAT))) out.push("tagged " + (vegan ? "vegan" : "VEG") + " but lists " + w.toLowerCase());
    const dfree = all.replace(/\b(cocoa|peanut|almond|nut|apple|cashew|coconut|vegan|plant) (butter|milk|cream|cheese|yogurt)\b/gi, "").replace(/\bvegan [a-z]+ (cream|cheese)\b/gi, "").replace(/\bcream of (tartar|coconut)\b/gi, "");
    if ((vegan || t.includes("DF")) && (w = (dfree.match(DAIRY) || [])[0])) out.push("tagged " + (vegan ? "vegan" : "DF") + " but lists " + w.toLowerCase());
    if (t.includes("NF") && (w = has(NUTS))) out.push("tagged NF but lists " + w.toLowerCase());
    if (t.includes("GF") && !/gluten[- ]free/i.test(all) && (w = has(WHEAT))) out.push("tagged GF but lists " + w.toLowerCase());
    return out;
  }
  const titleCase = (s) => s.toLowerCase().replace(/(^|[\s\/\-(])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/ (And|Or|Of|With|A|The|In|On|To) /g, (w) => w.toLowerCase());
  const fixCaps = (s) => (/[a-z]/.test(s) ? s : titleCase(s));

  function toItem(it, sec) {
    const cut = [];
    const trim = (s) => clean(s.replace(/\(([^()]*)\)/g, (m, x) => (ALLERGEN.test(x) ? m : (cut.push(clean(x)), " "))).replace(/\s+([,;.])/g, "$1")).replace(/^[,;\s]+|[,;\s]+$/g, "");
    let contains = "";
    const parts = [];
    for (const d of it.desc || []) {
      let tx = d.text || "";
      if (/^contains$/i.test(d.label || "")) { contains = tx; continue; }
      const m = tx.match(/^(.*?)[,;\s]*CONTAINS:\s*(.+)$/);
      if (m) { tx = m[1]; contains = m[2]; }
      if (!d.label && /^(serves|feeds)\s+(up to\s+)?\d/i.test(tx)) continue; // party size, not menu copy
      if (/^(individually|deliver|send)\b.*\b(wrap|packag|cold|hot|at \d)/i.test(tx)) { cut.push(tx); continue; }
      if (tx) parts.push((d.label ? d.label + ": " : "") + tx);
    }
    for (const g of it.groups || []) {
      const o = g.options.map((x) => x.label || x.text).filter(Boolean);
      if (o.length) parts.push(o.join(", "));
    }
    let raw = parts.join(", ").replace(/\s*\b(SERVICE PERSONNEL|ADDITIONAL SERVICES|EQUIPMENT)\b.*$/, "");
    raw = raw.replace(/,?\s*\binspired by [^,;(]+/i, (m) => { cut.push(clean(m.replace(/^,/, ""))); return ""; });
    const desc = trim(raw).replace(/,\s*,/g, ",");
    const name = fixCaps(trim(it.name));
    const tags = clean(it.tags || "").split(/[\s,]+/).filter(Boolean).join(", ");
    const checks = tagChecks(name, desc, tags);
    if (!tags && !contains) checks.push("no allergen or dietary info on the SEO");
    return { name, desc, tags, contains: contains.replace(/[,;.\s]+$/, ""), qty: it.qty, section: sec, count: OFF.test(name) ? 0 : 1, checks: OFF.test(name) ? [] : checks, cut };
  }

  async function read(file) {
    if (!/\.pdf$/i.test(file.name || "") && file.type !== "application/pdf") throw new Error("This isn't a PDF. In Caterease, save the SEO as a PDF and drop that here.");
    await loadPdfJs();
    const buf = new Uint8Array(await file.arrayBuffer());
    let pdf;
    try { pdf = await root.pdfjsLib.getDocument({ data: buf }).promise; } catch (e) { throw new Error("This PDF couldn't be opened. Save the SEO from Caterease again and retry."); }
    const raw = await root.SEO_LINES.extractRows(pdf);
    if (raw.length < 5) throw new Error("This PDF is a picture or a scan, so the menu can't be read. Save the SEO straight from Caterease.");
    if (!raw.some((r) => /MENU & INCLUSIONS|SPECIAL EVENT ORDER/.test(r.text))) throw new Error("This doesn't look like a Caterease SEO. Use the Production SEO.");
    const { rows, alerts } = prep(raw);
    const P = root.SEO_PARSE.parse(rows), m = P.meta;
    const items = [], notes = [], secs = [];
    P.sections.forEach((s, sx) => {
      secs.push({ title: fixCaps(clean(s.header)), pack: fixCaps(clean(s.package)), notes: (s.notes || []).concat(s.setupNote || []), inc: (s.inclusions || []).map((x) => clean(x.label + " " + x.text)) });
      for (const n of s.notes || []) if (!/^\d{1,2}(:\d\d)?\s*([ap]m)?\b.{0,14}$/i.test(n)) notes.push(n);
      for (const it of s.items) {
        if (KITCHEN.test(it.name)) { notes.push(clean(it.name)); continue; }
        const x = toItem(it, fixCaps(clean(s.header)));
        x.sx = sx;
        if (x.name) items.push(x);
      }
    });
    // the "Notes:" block under the menu, up to the page footer or the next heading
    const general = [];
    for (let i = raw.findIndex((r) => /^notes?\s*:/i.test(r.text)), a = i; a >= 0 && i < raw.length && i < a + 15; i++) {
      const t = clean(raw[i].text).replace(/^notes?\s*:\s*/i, "");
      if (/Stuff Catering, LLC|^Page \d+|^(ADDITIONAL SERVICES|SERVICE PERSONNEL|EQUIPMENT|INVESTMENT BREAKDOWN|PAYMENT TERMS)/i.test(t)) break;
      if (t) general.push(t);
    }
    if (!items.length) throw new Error("No dishes were found on this SEO.");
    const kind = [m.event_type, m.event_info].join(" ");
    // short label printed small on each card so it can be matched to its event: "Meshel Platter Delivery · 12/30"
    const label = [clean(m.party || m.client).slice(0, 48), m.iso ? +m.iso.slice(5, 7) + "/" + +m.iso.slice(8, 10) : ""].filter(Boolean).join(" \u00b7 ");
    for (const i of items) i.ev = label;
    return { file: file.name, seo: m.event_no, party: clean(m.party || m.client), client: m.client, date: m.date, iso: m.iso || "", market: m.market, delivery: /deliver|pick.?up|wholesale|drop.?off/i.test(kind), items, notes, alerts, secs, general, kind, guests: +m.guests || null };
  }

  // ---------- the panel ----------
  const CSS = `.su{font-family:Lato,Arial,sans-serif;font-size:13px;line-height:1.4;color:#202020}
.su *{box-sizing:border-box}
.su-drop{display:block;border:1.5px dashed #8a8a86;border-radius:6px;padding:16px 12px;text-align:center;cursor:pointer;background:#fefff9}
.su-drop b{display:block;font-size:14px}.su-drop span{color:#5b5b57;font-size:12px}
.su-drop.over,.su-drop:focus-within{border-color:#202020;border-style:solid}
.su-drop input{position:absolute;opacity:0;width:1px;height:1px}
.su-msg{margin-top:8px;font-size:12px}.su-msg.bad{color:#9b1c1c;font-weight:700}
.su-ev{margin-top:12px;border-top:1px solid #d6d6d1;padding-top:10px}
.su-h{display:flex;gap:8px;justify-content:space-between;align-items:flex-start;font-weight:700}
.su-h small{display:block;font-weight:400;color:#5b5b57;font-size:12px}
.su-x,.su-l{border:0;background:none;padding:2px 4px;cursor:pointer;color:inherit;text-decoration:underline;font:inherit;font-size:12px;font-weight:400}
.su-al{margin:8px 0;padding:7px 9px;background:#9b1c1c;color:#fff;border-radius:4px;font-weight:700;font-size:12px}
.su-sec{margin:10px 0 2px;font-size:11px;font-weight:700;color:#5b5b57}
.su-r{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:start;padding:5px 0;border-bottom:1px solid #ecece7}
.su-r.off .su-n{opacity:.5}
.su-p{border:0;background:none;padding:0;margin:0;font:inherit;color:inherit;text-align:left;cursor:pointer}.su-p:hover{text-decoration:underline}
.su-r.cur{background:#ecece7;box-shadow:-6px 0 0 #ecece7,6px 0 0 #ecece7}.su-r.cur .su-p{font-weight:700}.su.dk .su-r.cur{background:#3a3a3a;box-shadow:-6px 0 0 #3a3a3a,6px 0 0 #3a3a3a}
.su-r input{width:50px;padding:5px;border:1px solid #a9a9a3;border-radius:4px;font:inherit;text-align:center;background:#fff;color:#202020}
.su-q{color:#5b5b57;font-size:11px;white-space:nowrap}
.su-w{color:#8a4b00;font-size:11.5px;display:block}.su-c{color:#5b5b57;font-size:11.5px;display:block}
.su-go{width:100%;margin-top:12px;padding:11px;border:0;border-radius:6px;background:#202020;color:#fff;font:inherit;font-weight:700;font-size:14px;cursor:pointer}
.su-nt{margin-top:8px;font-size:12px;color:#5b5b57}.su-nt summary{cursor:pointer}.su-nt ul{margin:4px 0 0 16px;padding:0}
.su.dk{color:#f3f3ee}.su.dk .su-drop{background:#2a2a2a;border-color:#8a8a86}.su.dk .su-drop span,.su.dk .su-h small,.su.dk .su-sec,.su.dk .su-q,.su.dk .su-c,.su.dk .su-nt{color:#bdbdb6}
.su.dk .su-drop.over{border-color:#fff}.su.dk .su-ev{border-color:#444}.su.dk .su-r{border-color:#333}.su.dk .su-w{color:#ffc46b}.su.dk .su-msg.bad{color:#ff9d9d}.su.dk .su-go{background:#fefff9;color:#202020}
@media print{.su{display:none!important}}`;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  function mount(host, opt) {
    opt = Object.assign({ noun: "card", counts: true }, opt);
    if (!document.getElementById("su-css")) { const s = el("style"); s.id = "su-css"; s.textContent = CSS; document.head.appendChild(s); }
    const box = el("div", "su" + (opt.dark ? " dk" : ""));
    const drop = el("label", "su-drop"), inp = el("input");
    inp.type = "file"; inp.accept = "application/pdf,.pdf"; inp.multiple = !opt.single;
    drop.append(inp, el("b", "", opt.single ? "Drop the Production SEO here" : "Drop Production SEOs here"), el("span", "", "or click to choose. PDF from Caterease" + (opt.single ? "." : ", one or several.")));
    const msg = el("div", "su-msg"); msg.setAttribute("role", "status");
    const list = el("div");
    box.append(drop, msg, list); host.appendChild(box);
    let evs = [], lastOut = [];
    const plural = (n) => n + " " + opt.noun + (n === 1 ? "" : "s");
    const total = () => evs.reduce((a, e) => a + e.items.reduce((b, i) => b + i.count, 0), 0);
    const send = () => {
      const out = [];
      for (const e of evs) for (const i of e.items) for (let k = 0; k < (opt.counts ? i.count : Math.min(1, i.count)); k++) out.push(i);
      lastOut = out;
      opt.onItems(out, evs);
    };
    let rowOf = new Map();
    const mark = (item) => { for (const [i, r] of rowOf) r.classList.toggle("cur", i === item); };
    function draw() {
      list.textContent = ""; rowOf = new Map();
      let go = null;
      const upd = () => { if (go) { go.textContent = "Update " + plural(total()); go.hidden = false; } };
      evs.forEach((e, n) => {
        const d = el("div", "su-ev"), h = el("div", "su-h"), t = el("div", "", e.party || e.file);
        t.appendChild(el("small", "", [e.seo, e.date].filter(Boolean).join(" · ")));
        const x = el("button", "su-x", "Remove"); x.type = "button"; x.onclick = () => { evs.splice(n, 1); msg.textContent = ""; draw(); send(); };
        h.append(t, x); d.appendChild(h);
        for (const a of e.alerts) d.appendChild(el("div", "su-al", a));
        let sec = null;
        for (const i of e.items) {
          if (i.section !== sec) { sec = i.section; if (sec && sec !== "Menu") d.appendChild(el("div", "su-sec", sec)); }
          const r = el("div", "su-r" + (i.count ? "" : " off")), nm = el("div", "su-n", opt.onPick ? "" : i.name + " ");
          // onPick: clicking the dish shows its card in the tool's preview
          if (opt.onPick) { const b = el("button", "su-p", i.shown || i.name); b.type = "button"; b.onclick = () => { if (go && !go.hidden) go.click(); opt.onPick(i, lastOut.indexOf(i)); }; nm.append(b, " "); }
          rowOf.set(i, r);
          if (i.qty) nm.appendChild(el("span", "su-q", "(SEO qty " + i.qty + ")"));
          for (const c of i.checks) nm.appendChild(el("span", "su-w", "Check: " + c));
          if (i.cut.length) nm.appendChild(el("span", "su-c", "Left off: " + i.cut.join("; ")));
          const q = el("input");
          if (opt.counts) { q.type = "number"; q.min = 0; q.max = 99; q.value = i.count; 
            const set = () => { i.count = Math.max(0, Math.min(99, parseInt(q.value, 10) || 0)); r.classList.toggle("off", !i.count); };
            // live: the tool keeps hand edits, so a new count applies at once with no Update button
            if (opt.live) q.onchange = () => { set(); q.value = i.count; stat(); send(); }; else q.oninput = () => { set(); upd(); }; }
          else { q.type = "checkbox"; q.checked = !!i.count; q.style.width = "20px"; q.style.height = "20px"; q.onchange = () => { i.count = q.checked ? 1 : 0; r.classList.toggle("off", !i.count); upd(); }; }
          q.setAttribute("aria-label", (opt.counts ? "How many " + opt.noun + "s for " : "Include ") + i.name);
          r.append(nm, q); d.appendChild(r);
        }
        if (e.notes.length) { const nt = el("details", "su-nt"); nt.open = e.notes.some((x) => /\b(no|without|allerg\w*|free)\b/i.test(x)); nt.appendChild(el("summary", "", "Notes on the SEO, not printed (" + e.notes.length + ")")); const u = el("ul"); e.notes.forEach((x) => u.appendChild(el("li", "", x))); nt.appendChild(u); d.appendChild(nt); }
        list.appendChild(d);
      });
      if (evs.length) { go = el("button", "su-go"); go.type = "button"; go.hidden = true; go.onclick = () => { send(); go.hidden = true; }; list.appendChild(go); }
    }
    const stat = (bad) => {
      const ck = evs.reduce((a, e) => a + e.items.filter((i) => i.count && i.checks.length).length, 0);
      msg.textContent = (evs.length ? plural(total()) + " ready." + (ck ? " " + ck + (ck === 1 ? " dish" : " dishes") + " to check below." : "") : "") + (bad && bad.length ? " " + bad.join(" ") : "");
      msg.className = "su-msg" + (bad && bad.length ? " bad" : "");
    };
    // a card renamed in the tool keeps the same name in the list
    const rename = (item, name) => { item.shown = name; const r = rowOf.get(item), b = r && r.querySelector(".su-p"); if (b) b.textContent = name || item.name; };
    const clear = () => { evs = []; msg.textContent = ""; draw(); };
    async function add(files) {
      files = [...files]; if (!files.length) return;
      if (opt.single) { files = files.slice(0, 1); evs = []; }
      msg.className = "su-msg"; msg.textContent = "Reading…";
      const bad = [];
      for (const f of files) {
        try {
          const e = await read(f);
          const at = evs.findIndex((x) => x.seo && x.seo === e.seo);
          if (at >= 0) evs[at] = e; else evs.push(e);
        } catch (err) { bad.push(f.name + ": " + err.message); }
      }
      evs.sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0));
      stat(bad);
      draw();
      if (evs.length) { send(); document.title = (opt.title || "Labels") + " - " + evs.map((e) => e.party).join(", ").slice(0, 80); }
    }
    inp.onchange = () => { add(inp.files); inp.value = ""; };
    // a file dropped anywhere on the page counts, so a near miss doesn't open the PDF in the browser
    const isPdf = (e) => e.dataTransfer && [...(e.dataTransfer.items || [])].some((i) => i.kind === "file" && !/^image\//.test(i.type));
    addEventListener("dragover", (e) => { if (isPdf(e)) { e.preventDefault(); drop.classList.add("over"); } });
    addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop.classList.remove("over"); });
    addEventListener("drop", (e) => { if (isPdf(e)) { e.preventDefault(); drop.classList.remove("over"); add(e.dataTransfer.files); } });
    return { add, mark, rename, clear, get events() { return evs; } };
  }
  // the pasted-list format every label tool already understands
  const toText = (items, o) => items.map((i) => [i.name, i.desc, i.tags, i.contains ? "Contains: " + i.contains : "", o && o.event && i.ev ? "Event: " + i.ev : ""].filter(Boolean).join("\n")).join("\n\n");
  root.SEO_UPLOAD = { mount, read, toText };
})(window);
