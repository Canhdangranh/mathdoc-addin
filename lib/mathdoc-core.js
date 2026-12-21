/* eslint-disable */
// Tự động trích từ MathDoc.html bởi scripts/cap_nhat_core
// Nguồn: MathDoc.html (2026-12-21T11:10:06.123Z)
// KHÔNG sửa tay phần trích từ MathDoc — hãy chạy lại: node scripts/cap_nhat_core

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MathDocCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // ===================== PHẦN TRÍCH TỪ MathDoc.html =====================
// Đọc file Compound File Binary (OLE) tối giản: chỉ cần lấy nội dung một luồng theo tên.
function cfbReadStream(buf, wantName) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  for (let i = 0; i < 8; i++) if (u8[i] !== sig[i]) throw new Error("không phải file OLE");
  const ssz = 1 << dv.getUint16(0x1e, true);
  const mssz = 1 << dv.getUint16(0x20, true);
  const firstDir = dv.getUint32(0x30, true);
  const cutoff = dv.getUint32(0x38, true);
  const firstMiniFat = dv.getUint32(0x3c, true);
  let difatSec = dv.getUint32(0x44, true);
  const secOff = (n) => (n + 1) * ssz;
  // danh sách sector của bảng FAT
  const fatSecs = [];
  for (let i = 0; i < 109; i++) {
    const s = dv.getUint32(0x4c + i * 4, true);
    if (s < 0xfffffffa) fatSecs.push(s);
  }
  let guard = 0;
  while (difatSec < 0xfffffffa && guard++ < 10000) {
    const o = secOff(difatSec);
    for (let i = 0; i < ssz / 4 - 1; i++) {
      const s = dv.getUint32(o + i * 4, true);
      if (s < 0xfffffffa) fatSecs.push(s);
    }
    difatSec = dv.getUint32(o + ssz - 4, true);
  }
  const perSec = ssz / 4;
  const fat = (n) => {
    const fs = fatSecs[Math.floor(n / perSec)];
    return dv.getUint32(secOff(fs) + (n % perSec) * 4, true);
  };
  const chain = (start) => {
    const out = [];
    let s = start, g = 0;
    while (s < 0xfffffffa && g++ < 1e6) { out.push(s); s = fat(s); }
    return out;
  };
  const readChain = (start, size) => {
    const secs = chain(start);
    const out = new Uint8Array(size != null ? size : secs.length * ssz);
    let p = 0;
    for (const s of secs) {
      const o = secOff(s);
      const n = Math.min(ssz, out.length - p);
      if (n <= 0) break;
      out.set(u8.subarray(o, o + n), p);
      p += n;
    }
    return out;
  };
  // thư mục
  const dir = readChain(firstDir);
  const ddv = new DataView(dir.buffer);
  const entries = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nlen = ddv.getUint16(o + 64, true);
    let name = "";
    for (let i = 0; i < Math.max(0, nlen / 2 - 1); i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
    entries.push({ name, type: dir[o + 66], start: ddv.getUint32(o + 116, true), size: ddv.getUint32(o + 120, true) });
  }
  const root = entries[0];
  const ent = entries.find((e) => e.type === 2 && e.name === wantName);
  if (!ent) throw new Error("không có luồng " + wantName);
  if (ent.size >= cutoff) return readChain(ent.start, ent.size);
  // luồng nhỏ nằm trong mini stream
  const ministream = readChain(root.start, root.size);
  const minifat = readChain(firstMiniFat);
  const mdv = new DataView(minifat.buffer);
  const out = new Uint8Array(ent.size);
  let s = ent.start, p = 0, g = 0;
  while (s < 0xfffffffa && p < ent.size && g++ < 1e6) {
    const n = Math.min(mssz, ent.size - p);
    out.set(ministream.subarray(s * mssz, s * mssz + n), p);
    p += n;
    s = mdv.getUint32(s * 4, true);
  }
  return out;
}

;
// Đọc dữ liệu MathType MTEF v5 -> cây công thức. Chuyển từ bản Python mtef.py.
const MT = {
  END: 0, LINE: 1, CHAR: 2, TMPL: 3, PILE: 4, MATRIX: 5, EMBELL: 6, RULER: 7,
  FONT_STYLE_DEF: 8, SIZE: 9, FULL: 10, SUBSYM: 14, COLOR: 15, COLOR_DEF: 16,
  FONT_DEF: 17, EQN_PREFS: 18, ENCODING_DEF: 19, FUTURE: 100,
  FN_TEXT: 1, FN_FUNCTION: 2, FN_VARIABLE: 3, FN_LCGREEK: 4, FN_UCGREEK: 5, FN_SYMBOL: 6,
  FN_VECTOR: 7, FN_NUMBER: 8, FN_MTEXTRA: 11, FN_EXPAND: 22, FN_MARKER: 23, FN_SPACE: 24,
};
const END_MARK = { end: true };

function mtefParse(data) {
  let p = 0;
  const d = data;
  const fonts = {}, styles = {};
  let fontN = 0;
  const u8 = () => { if (p >= d.length) throw new Error("hết dữ liệu"); return d[p++]; };
  const u16 = () => { const v = d[p] | (d[p + 1] << 8); p += 2; return v; };
  const i16 = () => { const v = u16(); return v >= 0x8000 ? v - 0x10000 : v; };
  const cstr = () => { let s = ""; while (d[p] !== 0) { if (p >= d.length) throw new Error("chuỗi hỏng"); s += String.fromCharCode(d[p++]); } p++; return s; };
  const nudge = (o) => { if (o & 0x08) { const dx = u8(), dy = u8(); if (dx === 128 && dy === 128) { i16(); i16(); } } };
  const dims = (count) => {
    let got = 0, hi = true, cur = 0;
    while (got < count) {
      let nib;
      if (hi) { cur = u8(); nib = cur >> 4; } else nib = cur & 0x0f;
      hi = !hi;
      if (nib === 0x0f) got++;
    }
  };
  const ruler = () => { const n = u8(); for (let i = 0; i < n; i++) { u8(); i16(); } };
  const objlist = () => {
    const out = [];
    for (;;) {
      const o = record();
      if (o === END_MARK) return out;
      if (o !== null) out.push(o);
    }
  };
  function record() {
    const tag = u8();
    switch (tag) {
      case 0: return END_MARK;
      case 1: { // LINE
        const o = u8(); nudge(o);
        if (o & 0x04) i16();
        if (o & 0x02) ruler();
        if (o & 0x01) return { t: "line", items: [], nul: true };
        return { t: "line", items: objlist() };
      }
      case 2: { // CHAR
        const o = u8(); nudge(o);
        const tf = u8() - 128;
        let code = null, fp = null;
        if (!(o & 0x20)) code = u16();
        if (o & 0x04) fp = u8();
        if (o & 0x10) fp = u16();
        const emb = (o & 0x01) ? objlist() : [];
        return { t: "char", tf, code, emb, fs: !!(o & 0x02), fp };
      }
      case 3: { // TMPL
        const o = u8(); nudge(o);
        const sel = u8();
        let v = u8();
        if (v & 0x80) v = (v & 0x7f) | (u8() << 7);
        const topt = u8();
        return { t: "tmpl", sel, v, opt: topt, subs: objlist() };
      }
      case 4: { // PILE
        const o = u8(); nudge(o);
        const ha = u8(), va = u8();
        if (o & 0x02) ruler();
        return { t: "pile", ha, va, lines: objlist() };
      }
      case 5: { // MATRIX
        const o = u8(); nudge(o);
        const va = u8(), hj = u8(), vj = u8(), rows = u8(), cols = u8();
        p += Math.floor(((rows + 1) * 2 + 7) / 8);
        p += Math.floor(((cols + 1) * 2 + 7) / 8);
        return { t: "matrix", va, hj, vj, rows, cols, cells: objlist() };
      }
      case 6: { const o = u8(); nudge(o); return { t: "embell", e: u8() }; }
      case 7: ruler(); return null;
      case 8: u8(); u8(); return null;
      case 9: { const ls = u8(); if (ls === 101) i16(); else if (ls === 100) { u8(); i16(); } else u8(); return null; }
      case 10: case 11: case 12: case 13: case 14: return null;
      case 15: u8(); return null;
      case 16: { const o = u8(); p += 2 * ((o & 1) ? 4 : 3); if (o & 4) cstr(); return null; }
      case 17: { u8(); fontN++; fonts[fontN] = cstr(); return null; }
      case 18: {
        u8(); dims(u8()); dims(u8());
        const n = u8();
        for (let i = 0; i < n; i++) { const fd = u8(); if (fd) styles[i] = [fd, u8()]; }
        return null;
      }
      case 19: cstr(); return null;
      case 0x66: u8(); cstr(); cstr(); return null; // MathType 7: thuộc tính (TeX input...)
      default:
        if (tag >= 100) { const ln = u16(); p += ln; return null; }
        throw new Error("bản ghi lạ " + tag + " tại " + (p - 1));
    }
  }
  const ver = u8();
  if (ver !== 5) throw new Error("MTEF phiên bản " + ver + " chưa hỗ trợ");
  p += 4; cstr(); u8();
  const body = [];
  while (p < d.length) {
    const o = record();
    if (o === END_MARK) break;
    if (o !== null) body.push(o);
  }
  for (let i = p; i < d.length; i++) if (d[i]) throw new Error("còn " + (d.length - p) + " byte chưa đọc");
  const root = body.length === 1 ? body[0] : { t: "line", items: body };
  return { root, fonts, styles };
}

// Lấy MTEF từ nội dung oleObjectN.bin
function oleToMtef(bin) {
  const raw = cfbReadStream(bin, "Equation Native");
  const hdr = raw[0] | (raw[1] << 8);
  return raw.subarray(hdr);
}

;
// Cây MTEF -> OMML (công thức gốc của Word). Chuyển nguyên từ convert.py.
const TCVN3 = {
  0xA1: "Ă", 0xA2: "Â", 0xA3: "Ê", 0xA4: "Ô", 0xA5: "Ơ", 0xA6: "Ư", 0xA7: "Đ",
  0xA8: "ă", 0xA9: "â", 0xAA: "ê", 0xAB: "ô", 0xAC: "ơ", 0xAD: "ư", 0xAE: "đ",
  0xB5: "à", 0xB6: "ả", 0xB7: "ã", 0xB8: "á", 0xB9: "ạ",
  0xBB: "ằ", 0xBC: "ẳ", 0xBD: "ẵ", 0xBE: "ắ", 0xC6: "ặ",
  0xC7: "ầ", 0xC8: "ẩ", 0xC9: "ẫ", 0xCA: "ấ", 0xCB: "ậ",
  0xCC: "è", 0xCE: "ẻ", 0xCF: "ẽ", 0xD0: "é", 0xD1: "ẹ",
  0xD2: "ề", 0xD3: "ể", 0xD4: "ễ", 0xD5: "ế", 0xD6: "ệ",
  0xD7: "ì", 0xD8: "ỉ", 0xDC: "ĩ", 0xDD: "í", 0xDE: "ị",
  0xDF: "ò", 0xE1: "ỏ", 0xE2: "õ", 0xE3: "ó", 0xE4: "ọ",
  0xE5: "ồ", 0xE6: "ổ", 0xE7: "ỗ", 0xE8: "ố", 0xE9: "ộ",
  0xEA: "ờ", 0xEB: "ở", 0xEC: "ỡ", 0xED: "ớ", 0xEE: "ợ",
  0xEF: "ù", 0xF1: "ủ", 0xF2: "ũ", 0xF3: "ú", 0xF4: "ụ",
  0xF5: "ừ", 0xF6: "ử", 0xF7: "ữ", 0xF8: "ứ", 0xF9: "ự",
  0xFA: "ỳ", 0xFB: "ỷ", 0xFC: "ỹ", 0xFD: "ý", 0xFE: "ỵ",
};
const MT_PUA = {
  0xEC07: "|", 0xEC08: "|", 0xEC09: "‖", 0xEC0A: "‖", 0xEB00: "⟨", 0xEB01: "⟩",
  0xEF00: "", 0xEF01: " ", 0xEF02: " ", 0xEF03: " ", 0xEF04: " ",
  0xEF05: " ", 0xEF06: "  ", 0xEF07: "", 0xEF08: "", 0xE98F: "⇀", 0xE990: "↼",
};
const EMBELL_ACC = { 2: "̇", 3: "̈", 4: "⃛", 8: "̃", 9: "̂", 11: "⃗", 12: "⃖",
  13: "⃡", 14: "⃑", 15: "⃐", 17: "̅", 19: "̑", 24: "⃜" };
const EMBELL_PRIME = { 5: "′", 6: "″", 18: "‴", 7: "‵" };
const K_VAR = "i", K_TEXT = "t", K_FUNC = "f", K_PLAIN = "p", K_BOLD = "b";
const OPS = "+-−=<>≤≥≠±∓×÷·,;:∈∉⊂⊃⊆⊇∪∩→⇒⇔∞";
const isOp = (ch) => OPS.includes(ch);
const isAlpha = (s) => s.length > 0 && /^\p{L}+$/u.test(s);
const xesc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function MtCtx(eq) {
  this.eq = eq;
  this.unknown = new Set();
}
MtCtx.prototype.fontOf = function (tf) {
  if (tf < 0) return this.eq.fonts[-tf] || "";
  const st = this.eq.styles[tf - 1];
  return st ? this.eq.fonts[st[0]] || "" : "";
};
MtCtx.prototype.charText = function (c) {
  let code = c.code;
  if (code == null) code = c.fp || 0;
  if (code in MT_PUA) return MT_PUA[code];
  if (code >= 0xE000 && code < 0xF900) { this.unknown.add("0x" + code.toString(16)); return ""; }
  if (code >= 0xA1 && code <= 0xFE) {
    const f = this.fontOf(c.tf).toLowerCase();
    if (f.startsWith(".vn")) {
      let s = TCVN3[code] || String.fromCharCode(code);
      if (f.endsWith("h")) s = s.toUpperCase();
      return s;
    }
  }
  return String.fromCodePoint(code);
};
MtCtx.prototype.kind = function (c) {
  const tf = c.tf;
  if (tf === 1 || (tf < 0 && isAlpha(this.charText(c)))) return K_TEXT;
  if (tf === 2) return K_FUNC;
  if (tf === 3 || tf === 4) return K_VAR;
  if (tf === 7) return K_BOLD;
  return K_PLAIN;
};

function mtAtoms(ctx, line) {
  if (!line) return [];
  const items = line.t === "line" ? (line.nul ? [] : line.items) : [line];
  const out = [];
  for (const it of items) {
    if (it.t === "char") {
      if (it.tf === 23) continue;
      const txt = ctx.charText(it);
      if (!txt) continue;
      let k = ctx.kind(it);
      if (it.tf === 24) k = K_PLAIN;
      const primes = it.emb.map((e) => EMBELL_PRIME[e.e] || "").join("");
      const accs = it.emb.filter((e) => e.e in EMBELL_ACC).map((e) => EMBELL_ACC[e.e]);
      let node = ["run", k, txt];
      const last = out[out.length - 1];
      if (!accs.length && last && last[0] === "run" && last[1] === k && [K_TEXT, K_FUNC, K_PLAIN, K_VAR].includes(k)
          && !(k === K_FUNC && it.fs) && !isOp(last[2].slice(-1)) && !isOp(txt)) {
        out[out.length - 1] = ["run", k, last[2] + txt];
      } else {
        for (const a of accs) node = ["acc", a, [node]];
        out.push(node);
      }
      if (primes) out.push(["run", K_PLAIN, primes]);
    } else if (it.t === "tmpl" && (it.sel === 27 || it.sel === 28 || it.sel === 29)) {
      const subs = it.subs.concat([null, null]);
      const sub = it.sel !== 28 ? mtAtoms(ctx, subs[0]) : [];
      let sup = it.sel !== 27 ? mtAtoms(ctx, subs[1]) : [];
      if (it.sel === 28 && !sup.length) sup = mtAtoms(ctx, subs[0]);
      let base = out.length ? [out.pop()] : null;
      if (base && base[0][0] === "run" && base[0][2].length > 1 && base[0][1] !== K_FUNC) {
        const r = base[0];
        out.push(["run", r[1], r[2].slice(0, -1)]);
        base = [["run", r[1], r[2].slice(-1)]];
      }
      out.push(["script", base, sub, sup]);
    } else if (it.t === "tmpl" || it.t === "pile" || it.t === "matrix") {
      out.push([it.t, it]);
    }
  }
  const fixed = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    if (a[0] === "script" && a[1] === null && i + 1 < out.length) {
      fixed.push(["pre", [out[i + 1]], a[2], a[3]]);
      i++;
      continue;
    }
    fixed.push(a);
  }
  return fixed;
}

function mtRun(kind, text, rpr) {
  let mrpr, wfont;
  if (kind === K_TEXT) {
    mrpr = "<m:rPr><m:nor/></m:rPr>";
    wfont = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>';
  } else {
    const sty = { i: "", f: "p", p: "p", b: "b" }[kind];
    mrpr = sty ? `<m:rPr><m:sty m:val="${sty}"/></m:rPr>` : "";
    wfont = '<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>';
  }
  return `<m:r>${mrpr}<w:rPr>${wfont}${rpr}</w:rPr><m:t xml:space="preserve">${xesc(text)}</m:t></m:r>`;
}

const mtEmpty = (l) => !l || (l.t === "line" && (l.nul || !l.items.length));

function MtOmml(ctx, rpr) { this.ctx = ctx; this.rpr = rpr || ""; }
MtOmml.prototype.ctrl = function () { return this.rpr ? `<m:ctrlPr><w:rPr>${this.rpr}</w:rPr></m:ctrlPr>` : ""; };
MtOmml.prototype.line = function (obj) { return this.seq(mtAtoms(this.ctx, obj)); };
MtOmml.prototype.seq = function (lst) {
  lst = lst || [];
  const out = [];
  let i = 0;
  while (i < lst.length) {
    const a = lst[i];
    const isF = a[0] === "run" && a[1] === K_FUNC && a[2].length > 1 && isAlpha(a[2]);
    if ((isF || (a[0] === "tmpl" && a[1].sel === 23)) && i + 1 < lst.length
        && !(lst[i + 1][0] === "run" && isOp(lst[i + 1][2].slice(0, 1)))) {
      const arg = [lst[i + 1]];
      i += 2;
      if (arg[0][0] === "run" && arg[0][1] === K_VAR && i < lst.length && lst[i][0] === "tmpl" && lst[i][1].sel <= 9) {
        arg.push(lst[i]); i++;
      }
      const name = isF ? this.atom(a) : this.tmpl(a[1], true);
      out.push(`<m:func><m:funcPr>${this.ctrl()}</m:funcPr><m:fName>${name}</m:fName><m:e>${arg.map((x) => this.atom(x)).join("")}</m:e></m:func>`);
      continue;
    }
    out.push(this.atom(a));
    i++;
  }
  return out.join("");
};
MtOmml.prototype.atom = function (a) {
  const t = a[0];
  if (t === "run") return mtRun(a[1], a[2], this.rpr);
  if (t === "acc") return `<m:acc><m:accPr><m:chr m:val="${xesc(a[1])}"/>${this.ctrl()}</m:accPr><m:e>${this.seq(a[2])}</m:e></m:acc>`;
  if (t === "script") {
    const base = a[1] || [], sub = a[2], sup = a[3];
    const e = `<m:e>${this.seq(base)}</m:e>`;
    if (sub.length && sup.length) return `<m:sSubSup>${e}<m:sub>${this.seq(sub)}</m:sub><m:sup>${this.seq(sup)}</m:sup></m:sSubSup>`;
    if (sub.length) return `<m:sSub>${e}<m:sub>${this.seq(sub)}</m:sub></m:sSub>`;
    return `<m:sSup>${e}<m:sup>${this.seq(sup)}</m:sup></m:sSup>`;
  }
  if (t === "pre") return `<m:sPre><m:sub>${this.seq(a[2])}</m:sub><m:sup>${this.seq(a[3])}</m:sup><m:e>${this.seq(a[1])}</m:e></m:sPre>`;
  if (t === "pile") return this.pile(a[1]);
  if (t === "matrix") return this.matrix(a[1]);
  if (t === "tmpl") return this.tmpl(a[1]);
  throw new Error(t);
};
MtOmml.prototype.pile = function (p) {
  const jc = { 1: "left", 2: "center", 3: "right" }[p.ha] || "center";
  if (p.ha === 4) {
    const rows = p.lines.map((ln) => `<m:e>${this.aligned(ln)}</m:e>`).join("");
    return `<m:eqArr><m:eqArrPr>${this.ctrl()}</m:eqArrPr>${rows}</m:eqArr>`;
  }
  const rows = p.lines.map((ln) => `<m:mr><m:e>${this.line(ln)}</m:e></m:mr>`).join("");
  return `<m:m><m:mPr><m:baseJc m:val="center"/><m:plcHide m:val="1"/><m:mcs><m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="${jc}"/></m:mcPr></m:mc></m:mcs>${this.ctrl()}</m:mPr>${rows}</m:m>`;
};
MtOmml.prototype.aligned = function (ln) {
  const out = [];
  let done = false;
  for (const a of mtAtoms(this.ctx, ln)) {
    if (!done && a[0] === "run" && a[2] && "=<>≤≥≠≈⇔⇒".includes(a[2][0])) { out.push("<m:r><m:t>&amp;</m:t></m:r>"); done = true; }
    out.push(this.atom(a));
  }
  return out.join("");
};
MtOmml.prototype.matrix = function (m) {
  const rows = [];
  for (let r = 0; r < m.rows; r++) {
    const cells = m.cells.slice(r * m.cols, (r + 1) * m.cols);
    rows.push("<m:mr>" + cells.map((c) => `<m:e>${this.line(c)}</m:e>`).join("") + "</m:mr>");
  }
  const jc = { 1: "left", 2: "center", 3: "right" }[m.hj] || "center";
  return `<m:m><m:mPr><m:plcHide m:val="1"/><m:mcs><m:mc><m:mcPr><m:count m:val="${m.cols}"/><m:mcJc m:val="${jc}"/></m:mcPr></m:mc></m:mcs>${this.ctrl()}</m:mPr>${rows.join("")}</m:m>`;
};
MtOmml.prototype.tmpl = function (t, bare) {
  const sel = t.sel, v = t.v;
  const slots = t.subs.filter((s) => s.t !== "char");
  const chars = t.subs.filter((s) => s.t === "char").map((s) => this.ctx.charText(s));
  const slot = (i) => (i < slots.length ? this.line(slots[i]) : "");
  const C = this.ctrl();
  if (sel <= 9) {
    const defs = { 0: "⟨⟩", 1: "()", 2: "{}", 3: "[]", 4: "||", 5: "‖‖", 6: "⌊⌋", 7: "⌈⌉", 8: "⟦⟧", 9: "()" }[sel];
    const dl = [...defs];
    const hasL = sel === 9 || v & 1, hasR = sel === 9 || v & 2;
    const ch = chars.slice();
    const left = hasL ? (ch.length ? ch.shift() : dl[0]) : "";
    const right = hasR ? (ch.length ? ch.shift() : dl[1]) : "";
    return `<m:d><m:dPr><m:begChr m:val="${xesc(left)}"/><m:endChr m:val="${xesc(right)}"/>${C}</m:dPr><m:e>${slot(0)}</m:e></m:d>`;
  }
  if (sel === 10) {
    if (v & 1 && slots.length > 1 && !mtEmpty(slots[1])) return `<m:rad><m:radPr>${C}</m:radPr><m:deg>${slot(1)}</m:deg><m:e>${slot(0)}</m:e></m:rad>`;
    return `<m:rad><m:radPr><m:degHide m:val="1"/>${C}</m:radPr><m:deg/><m:e>${slot(0)}</m:e></m:rad>`;
  }
  if (sel === 11) {
    let typ = "";
    if (v & 2) typ = !(v & 4) ? '<m:type m:val="skw"/>' : '<m:type m:val="lin"/>';
    return `<m:f><m:fPr>${typ}${C}</m:fPr><m:num>${slot(0)}</m:num><m:den>${slot(1)}</m:den></m:f>`;
  }
  if (sel === 12 || sel === 13) {
    return `<m:bar><m:barPr><m:pos m:val="${sel === 12 ? "bot" : "top"}"/>${C}</m:barPr><m:e>${slot(0)}</m:e></m:bar>`;
  }
  if (sel >= 15 && sel <= 22) {
    const op = chars.length ? chars[chars.length - 1] : { 15: "∫", 16: "∑", 17: "∏", 18: "∐", 19: "⋃", 20: "⋂", 21: "∫", 22: "∑" }[sel];
    const loc = (sel === 15 || sel === 21) && !(v & 0x40) ? "subSup" : "undOvr";
    const lower = slots.length > 1 ? slot(1) : "";
    const upper = slots.length > 2 ? slot(2) : "";
    const hide = (lower ? "" : '<m:subHide m:val="1"/>') + (upper ? "" : '<m:supHide m:val="1"/>');
    return `<m:nary><m:naryPr><m:chr m:val="${xesc(op)}"/><m:limLoc m:val="${loc}"/>${hide}${C}</m:naryPr><m:sub>${lower}</m:sub><m:sup>${upper}</m:sup><m:e>${slot(0)}</m:e></m:nary>`;
  }
  if (sel === 23) {
    let x = slot(0);
    const lower = slots.length > 1 ? slot(1) : "";
    const upper = slots.length > 2 ? slot(2) : "";
    if (lower) x = `<m:limLow><m:limLowPr>${C}</m:limLowPr><m:e>${x}</m:e><m:lim>${lower}</m:lim></m:limLow>`;
    if (upper) x = `<m:limUpp><m:limUppPr>${C}</m:limUppPr><m:e>${x}</m:e><m:lim>${upper}</m:lim></m:limUpp>`;
    return bare ? x : x + mtRun(K_PLAIN, " ", this.rpr);
  }
  if (sel === 24 || sel === 25) {
    const top = !!(v & 1);
    const ch = top ? (sel === 24 ? "⏞" : "⎴") : (sel === 24 ? "⏟" : "⎵");
    let g = `<m:groupChr><m:groupChrPr><m:chr m:val="${ch}"/><m:pos m:val="${top ? "top" : "bot"}"/><m:vertJc m:val="${top ? "bot" : "top"}"/>${C}</m:groupChrPr><m:e>${slot(0)}</m:e></m:groupChr>`;
    if (slots.length > 1 && !mtEmpty(slots[1])) {
      const tag = top ? "limUpp" : "limLow";
      g = `<m:${tag}><m:e>${g}</m:e><m:lim>${slot(1)}</m:lim></m:${tag}>`;
    }
    return g;
  }
  if (sel >= 31 && sel <= 34) {
    const acc = chars.length ? chars[chars.length - 1] : { 31: "⃗", 32: "̃", 33: "̂", 34: "̑" }[sel];
    return `<m:acc><m:accPr><m:chr m:val="${xesc(acc)}"/>${C}</m:accPr><m:e>${slot(0)}</m:e></m:acc>`;
  }
  if (sel === 37) return `<m:borderBox><m:e>${slot(0)}</m:e></m:borderBox>`;
  if (sel === 14) {
    const ch = chars.length ? chars[chars.length - 1] : "→";
    const top = slot(0), bot = slots.length > 1 ? slot(1) : "";
    let g = `<m:groupChr><m:groupChrPr><m:chr m:val="${xesc(ch)}"/>${C}</m:groupChrPr><m:e><m:r><m:t></m:t></m:r></m:e></m:groupChr>`;
    if (top) g = `<m:limUpp><m:e>${g}</m:e><m:lim>${top}</m:lim></m:limUpp>`;
    if (bot) g = `<m:limLow><m:e>${g}</m:e><m:lim>${bot}</m:lim></m:limLow>`;
    return g;
  }
  this.ctx.unknown.add(`tmpl${sel}/${v}`);
  return slots.map((s) => this.line(s)).join("") + chars.map((c) => mtRun(K_PLAIN, c, this.rpr)).join("");
};

function mtefToOmml(eq, rpr) {
  const ctx = new MtCtx(eq);
  const body = new MtOmml(ctx, rpr).line(eq.root);
  return { xml: `<m:oMath>${body}</m:oMath>`, unknown: [...ctx.unknown] };
}

;
// OMML <-> MathML / LaTeX. Làm việc trên DOM (trình duyệt hoặc xmldom).
const NS_M = "http://schemas.openxmlformats.org/officeDocument/2006/math";
const NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

const kids = (el) => { const o = []; if (el) for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) o.push(n); return o; };
const mkid = (el, name) => kids(el).find((k) => k.localName === name && k.namespaceURI === NS_M) || null;
const mval = (el, prop, name, dflt) => {
  const pr = mkid(el, prop);
  const x = pr && mkid(pr, name);
  if (!x) return dflt;
  const v = x.getAttributeNS(NS_M, "val");
  return v === null || v === undefined ? (dflt === undefined ? "" : "1") : v;
};
const onOff = (v) => v !== undefined && v !== "0" && v !== "false" && v !== "off";
const hesc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function runInfo(r) {
  const rpr = mkid(r, "rPr");
  let nor = false, sty = null;
  if (rpr) {
    for (const k of kids(rpr)) {
      if (k.localName === "nor") nor = onOff(k.getAttributeNS(NS_M, "val") || "1");
      if (k.localName === "sty") sty = k.getAttributeNS(NS_M, "val");
    }
  }
  let text = "";
  for (const k of kids(r)) if (k.localName === "t") text += k.textContent;
  // run "kiểu MathType" (chữ thường Times New Roman + noProof) do MathDoc ghi: đọc lại như công thức
  if (nor) {
    const wr = kids(r).find((k) => k.localName === "rPr" && k.namespaceURI === NS_W);
    if (wr && kids(wr).some((k) => k.localName === "noProof")) {
      const it = kids(wr).some((k) => k.localName === "i" && onOff(k.getAttributeNS(NS_W, "val") ?? "1"));
      const bd = kids(wr).some((k) => k.localName === "b" && onOff(k.getAttributeNS(NS_W, "val") ?? "1"));
      text = text.replace(/\u2005/g, "").replace(/([,;])\u2009/g, "$1");
      return { nor: false, sty: bd ? (it ? "bi" : "b") : it ? null : "p", text, mt: true };
    }
  }
  return { nor, sty, text };
}

// ------------------------------------------------------------ OMML kiểu Word -> kiểu MathType (Times New Roman)
const MT_BIN = "+−-±∓×÷·=≠<>≤≥≈≡∈∉∋⊂⊃⊆⊇∪∩→⇒⇔←↔∥⊥∼≃≅∖";
const MT_OPEN = "([{⟨|";
// Chuẩn hoá cỡ chữ mọi phần của công thức (kể cả ctrlPr – Word dùng để định cỡ phân số, căn…)
function setMathSize(root, sz) {
  if (!sz) return;
  const doc = root.ownerDocument;
  const targets = [...Array.from(root.getElementsByTagNameNS(NS_M, "r")), ...Array.from(root.getElementsByTagNameNS(NS_M, "ctrlPr"))];
  for (const el of targets) {
    let w = kids(el).find((k) => k.localName === "rPr" && k.namespaceURI === NS_W);
    if (!w) { w = doc.createElementNS(NS_W, "w:rPr"); const mr = kids(el).find((k) => k.localName === "rPr" && k.namespaceURI === NS_M); el.insertBefore(w, mr ? mr.nextSibling : el.firstChild); }
    for (const tag of ["sz", "szCs"]) {
      let e = kids(w).find((k) => k.localName === tag);
      if (!e) { e = doc.createElementNS(NS_W, "w:" + tag); insertRprChild(w, e); }
      e.setAttributeNS(NS_W, "w:val", String(sz));
    }
  }
}
// Word luôn thu nhỏ phân số trong công thức cùng dòng (không có tùy chọn tắt).
// Đặt cỡ chữ riêng cho tử/mẫu (≈1,35 lần) để phân số cùng dòng to như công thức riêng dòng / MathType.
const INLINE_FRAC_K = 1.35;
const FRAC_INNER = new Set(["num", "den", "sub", "sup", "lim", "deg"]);
function inlineFracSize(root, baseHalf) {
  baseHalf = baseHalf || 26;
  const big = String(Math.round(baseHalf * INLINE_FRAC_K));
  const doc = root.ownerDocument;
  const oms = root.localName === "oMath" ? [root] : Array.from(root.getElementsByTagNameNS(NS_M, "oMath"));
  for (const om of oms) {
    let inPara = false;
    for (let a = om.parentNode; a; a = a.parentNode) if (a.localName === "oMathPara") { inPara = true; break; }
    if (inPara) continue;
    for (const f of Array.from(om.getElementsByTagNameNS(NS_M, "f"))) {
      let top = true;
      for (let a = f.parentNode; a && a !== om; a = a.parentNode) if (a.namespaceURI === NS_M && FRAC_INNER.has(a.localName)) { top = false; break; }
      if (!top) continue;
      for (const part of kids(f)) {
        if (part.localName !== "num" && part.localName !== "den") continue;
        const els = [...Array.from(part.getElementsByTagNameNS(NS_M, "r")), ...Array.from(part.getElementsByTagNameNS(NS_M, "ctrlPr"))];
        for (const el of els) {
          let w = kids(el).find((k) => k.localName === "rPr" && k.namespaceURI === NS_W);
          if (!w) { w = doc.createElementNS(NS_W, "w:rPr"); const mr = kids(el).find((k) => k.localName === "rPr" && k.namespaceURI === NS_M); el.insertBefore(w, mr ? mr.nextSibling : el.firstChild); }
          for (const tag of ["sz", "szCs"]) {
            let e = kids(w).find((k) => k.localName === tag);
            if (!e) { e = doc.createElementNS(NS_W, "w:" + tag); insertRprChild(w, e); }
            e.setAttributeNS(NS_W, "w:val", big);
          }
        }
      }
    }
  }
}
// cỡ gốc của công thức: w:sz đầu tiên không nằm trong tử/mẫu (tử/mẫu có thể đã được phóng to ở trên)
function mathBaseSzEl(om) {
  for (const e of Array.from(om.getElementsByTagNameNS(NS_W, "sz"))) {
    let inner = false;
    for (let a = e.parentNode; a && a !== om; a = a.parentNode) if (a.namespaceURI === NS_M && (a.localName === "num" || a.localName === "den")) { inner = true; break; }
    if (!inner) return e;
  }
  return null;
}
// tên hàm viết đứng (sin, cos, tan…) dù trong file gốc gõ như biến
const FN_RE = /(arcsin|arccos|arctan|arccot|cotg|sin|cos|tan|cot|tg|log|ln|lg|exp|lim|max|min)(?=$|[^A-Za-z]|[A-Za-z](?![A-Za-z]))/y;

function toMathTypeStyle(root, font, opts = {}) {
  font = font || "Times New Roman";
  const doc = root.ownerDocument;
  const mk = (ns, name) => doc.createElementNS(ns, name);
  function mkRun(text, italic, bold, baseW) {
    const r = mk(NS_M, "m:r");
    const mr = mk(NS_M, "m:rPr"); mr.appendChild(mk(NS_M, "m:nor")); r.appendChild(mr);
    const w = mk(NS_W, "w:rPr");
    const f = mk(NS_W, "w:rFonts");
    for (const a of ["ascii", "hAnsi", "cs", "eastAsia"]) f.setAttributeNS(NS_W, "w:" + a, font);
    w.appendChild(f);
    if (bold) { w.appendChild(mk(NS_W, "w:b")); w.appendChild(mk(NS_W, "w:bCs")); }
    if (italic) { w.appendChild(mk(NS_W, "w:i")); w.appendChild(mk(NS_W, "w:iCs")); }
    w.appendChild(mk(NS_W, "w:noProof"));
    if (baseW) for (const tag of ["color", "sz", "szCs"]) { const e = kids(baseW).find((k) => k.localName === tag); if (e) w.appendChild(e.cloneNode(true)); }
    r.appendChild(w);
    const t = mk(NS_M, "m:t"); t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve"); t.textContent = text;
    r.appendChild(t);
    return r;
  }
  function container(el) {
    let last = null; // "val" | "op" | "open" | null
    for (const c of kids(el)) {
      if (c.namespaceURI !== NS_M) continue;
      if (c.localName !== "r") {
        if (!c.localName.endsWith("Pr")) { walk(c); last = "val"; }
        continue;
      }
      const info = runInfo(c);
      const baseW = kids(c).find((k) => k.localName === "rPr" && k.namespaceURI === NS_W);
      if (info.mt) { last = "val"; continue; }
      if (info.nor) { // chữ thường thật (ví dụ "khi", "nếu"): chỉ đổi font
        if (baseW) { let f = kids(baseW).find((k) => k.localName === "rFonts"); if (!f) { f = mk(NS_W, "w:rFonts"); baseW.insertBefore(f, baseW.firstChild); } for (const a of ["ascii", "hAnsi", "cs", "eastAsia"]) f.setAttributeNS(NS_W, "w:" + a, font); }
        last = "val"; continue;
      }
      const sty = info.sty;
      const segs = [];
      const re = /(\p{L}\p{M}*)|(\d+(?:[.,]\d+)?)|(\s+)|([\s\S])/gu;
      let m;
      const upWord = (sty === "p" || sty === "b") && /^\p{L}{2,}$/u.test(info.text);
      if (upWord) segs.push({ t: info.text, it: false, b: sty === "b", k: "val" });
      else while (re.lastIndex < info.text.length) {
        // tên hàm (đầu chuỗi hoặc sau ký tự không phải chữ)
        const pos = re.lastIndex, prev = pos ? info.text[pos - 1] : "";
        if (opts.fnUpright !== false && !/[A-Za-z]/.test(prev)) {
          FN_RE.lastIndex = pos;
          const fm = FN_RE.exec(info.text);
          if (fm) {
            const next = info.text[pos + fm[0].length] || "";
            segs.push({ t: fm[0] + (/[\p{L}\d]/u.test(next) ? "\u2006" : ""), it: false, b: sty === "b" || sty === "bi", k: "val" });
            re.lastIndex = pos + fm[0].length;
            continue;
          }
        }
        m = re.exec(info.text);
        if (!m) break;
        if (m[1]) {
          const greek = /[\u0370-\u03ff]/.test(m[1]);
          const it = (sty === null || sty === "i" || sty === "bi") && !greek;
          segs.push({ t: m[1], it, b: sty === "b" || sty === "bi", k: "val" });
        } else if (m[2]) segs.push({ t: m[2], it: false, b: false, k: "val" });
        else if (m[3]) segs.push({ t: m[3], it: false, b: false, k: "sp" });
        else {
          const ch = m[4];
          let t = ch, k = "op";
          const prevKind = segs.length ? segs[segs.length - 1].k : last;
          if (MT_BIN.includes(ch)) {
            const unary = "+−-±∓".includes(ch) && (prevKind === null || prevKind === "op" || prevKind === "open");
            if (!unary) t = "\u2005" + ch + "\u2005";
          } else if (",;".includes(ch)) t = ch + "\u2009";
          else if (MT_OPEN.includes(ch)) k = "open";
          else if (")]}⟩".includes(ch)) k = "val";
          else k = "val";
          segs.push({ t, it: false, b: false, k });
        }
      }
      // bỏ khoảng trắng gõ tay sát dấu + − = … (đã có khoảng chuẩn)
      for (let q = segs.length - 1; q >= 0; q--) {
        if (segs[q].k !== "sp") continue;
        const a = segs[q - 1], b2 = segs[q + 1];
        if ((a && a.t.endsWith("\u2005")) || (b2 && b2.t.startsWith("\u2005"))) segs.splice(q, 1);
      }
      // gộp các đoạn cùng kiểu chữ
      const runs = [];
      for (const sg of segs) {
        const L = runs[runs.length - 1];
        if (L && L.it === sg.it && L.b === sg.b) L.t += sg.t; else runs.push({ t: sg.t, it: sg.it, b: sg.b });
        if (sg.k !== "sp") last = sg.k;
      }
      for (const R of runs) el.insertBefore(mkRun(R.t, R.it, R.b, baseW), c);
      el.removeChild(c);
    }
  }
  function walk(el) {
    if (el.namespaceURI !== NS_M) return;
    container(el);
  }
  walk(root);
  if (opts.sz) setMathSize(root, opts.sz);
  return root;
}

// ------------------------------------------------------------ OMML -> MathML
// dấu mũ dùng ký tự kết hợp có biến thể co giãn trong font toán (mũ rộng phủ cả ABC như \widehat)
const ACC_VISIBLE = { "\u20d7": "→", "\u0302": "\u0302", "\u0303": "\u0303", "\u0307": "˙", "\u0308": "¨", "\u0305": "\u0305", "\u0304": "\u0305", "\u00af": "\u0305",
  "\u0311": "\u23dc", "⌢": "\u23dc", "\u2322": "\u23dc", "\u20d6": "←", "\u20e1": "↔", "\u20d1": "⇀", "\u20d0": "↼", "\u20db": "⃛" };

// gạch nối "-" -> dấu trừ thật "−" (Times: gạch nối rất ngắn). Trong chữ thường giữ gạch nối nằm giữa hai chữ cái.
function mathMinus(text, nor) {
  return nor ? text.replace(/-/g, (m, i, t) => (/\p{L}/u.test(t[i - 1] || "") && /\p{L}/u.test(t[i + 1] || "") ? m : "\u2212")) : text.replace(/-/g, "\u2212");
}
function mmlTokens(text, info) {
  text = mathMinus(text, info.nor);
  if (info.nor) return `<mtext>${hesc(text.replace(/^ +| +$/g, (m) => "\u00a0".repeat(m.length)))}</mtext>`;
  const out = [];
  const re = /(\d+(?:[.,]\d+)?)|(\p{L}\p{M}*)|(\s+)|(.)/gsu;
  let m;
  const upright = info.sty === "p" || info.sty === "b";
  const variant = info.sty === "b" ? ' mathvariant="bold"' : (info.sty === "p" ? ' mathvariant="normal"' : "");
  // tên hàm dạng chữ đứng (sin, lim...) giữ nguyên thành một mi
  if (upright && /^\p{L}{2,}$/u.test(text)) return `<mi${variant}>${hesc(text)}</mi>`;
  while ((m = re.exec(text))) {
    if (m[1]) out.push(`<mn>${hesc(m[1])}</mn>`);
    else if (m[2]) out.push(`<mi${upright ? variant : ""}>${hesc(m[2])}</mi>`);
    else if (m[3]) {
      const w = { "\u2009": 0.17, "\u200a": 0.08, "\u205f": 0.22, "\u2004": 0.28, "\u2003": 1 }[m[3][0]] || 0.25;
      out.push(`<mspace width="${(w * m[3].length).toFixed(2)}em"/>`);
    } else if (ORD_SYMS.includes(m[4])) out.push(`<mi mathvariant="normal"${"ℝℕℤℚℂ∅".includes(m[4]) ? ' class="bb"' : ""}>${hesc(m[4])}</mi>`);
    else if ("()[]{}|‖⟨⟩".includes(m[4])) out.push(`<mo stretchy="false" lspace="0" rspace="0">${hesc(m[4])}</mo>`);
    else out.push(`<mo>${hesc(m[4])}</mo>`);
  }
  return out.join("").replace(/<mi([^>]*)>([ℝℕℤℚℂ])<\/mi>/gu, (all, at, c) => (at.includes("class=") ? all : `<mi mathvariant="normal" class="bb">${c}</mi>`));
}
const ORD_SYMS = "∞∅∂∇ℝℕℤℚℂ°′″‴∠△∆…⋯⋮⋱%";
// Dấu +/− đứng đầu hoặc sau toán tử khác là dấu một ngôi: bỏ khoảng cách hai bên (giống MathType/Word)
const MML_FN = "arcsin|arccos|arctan|arccot|sin|cos|tan|cot|tg|cotg|log|ln|lg|exp|lim|max|min";
function tightenMml(s) {
  // tên hàm, kể cả dạng có mũ (cos²); không chèn trước ngoặc thường: sin(x) như LaTeX
  s = s.replace(new RegExp(`(<\\/(?:mi|mn|mrow|msup|msub|msubsup|mfrac)>)?(<mi mathvariant="normal">(?:${MML_FN})<\\/mi>|<msup><mrow><mi mathvariant="normal">(?:${MML_FN})<\\/mi><\\/mrow><mrow>(?:(?!<\\/?mrow>).)*<\\/mrow><\\/msup>)(?=(<m(?:i|n|sup|sub|subsup|frac|sqrt|root|over)[ >]|<mrow>(?!<mo fence="true" stretchy="false"))|)`, "g"),
    (all, before, fn, next) => (before ? before + '<mspace width="0.17em"/>' : "") + fn + (next ? '<mspace width="0.17em"/>' : ""));
  return s.replace(/(<mrow>|<mo[^>]*>[^<]*<\/mo>|<math[^>]*>|<mtd[^>]*>|<msqrt>|<mfrac[^>]*>)(\s*)<mo>([+\u2212\-±∓])<\/mo>/g,
    (all, pre, sp, op) => (/>[)\]}|‖⟩′″!°%]<\/mo>$/.test(pre) ? all : `${pre}${sp}<mo form="prefix" lspace="0" rspace="0">${op}</mo>`))
    ;
}

function ommlToMathml(el) {
  let depth = 0; // > 0: đang ở chỉ số trên/dưới, cận (như LaTeX: bỏ khoảng trắng quanh dấu =, +, → ...)
  const row = (x) => `<mrow>${x}</mrow>`;
  const ch = (el) => kids(el).map(conv).join("");
  const part = (name) => row(ch(mkid(el, name)));
  function conv(n) { el = n; return convEl(n); }
  function convEl(n) {
    const name = n.localName;
    const sub = (nm) => {
      const k = mkid(n, nm);
      const scr = nm === "sub" || nm === "sup" || nm === "lim" || nm === "deg";
      if (scr) depth++;
      const r = row(k ? kids(k).map(convEl).join("") : "");
      if (scr) depth--;
      return r;
    };
    const isEmpty = (nm) => { const k = mkid(n, nm); return !k || !kids(k).some((c) => !c.localName.endsWith("Pr")); };
    switch (name) {
      case "oMath": return kids(n).map(convEl).join("");
      case "r": { const info = runInfo(n); const t = mmlTokens(info.text, info); return depth ? t.replace(/<mo>/g, '<mo lspace="0" rspace="0">') : t; }
      case "f": {
        const t = mval(n, "fPr", "type", "bar");
        if (t === "lin" || t === "skw") return row(sub("num") + "<mo>/</mo>" + sub("den"));
        return `<mfrac${t === "noBar" ? ' linethickness="0"' : ""}>${sub("num")}${sub("den")}</mfrac>`;
      }
      case "rad":
        if (onOff(mval(n, "radPr", "degHide")) || isEmpty("deg")) return `<msqrt>${sub("e")}</msqrt>`;
        return `<mroot>${sub("e")}${sub("deg")}</mroot>`;
      case "sSup": {
        const supEl = mkid(n, "sup");
        const supTxt = supEl ? kids(supEl).map((k) => (k.localName === "r" ? runInfo(k).text : "\u0000")).join("") : "";
        if (/^[′″‴']+$/.test(supTxt)) return row(sub("e") + `<mo class="prime" lspace="0" rspace="0">${supTxt.replace(/'/g, "′")}</mo>`); // f′ như MathType
        return `<msup>${sub("e")}${sub("sup")}</msup>`;
      }
      case "sSub": return `<msub>${sub("e")}${sub("sub")}</msub>`;
      case "sSubSup": return `<msubsup>${sub("e")}${sub("sub")}${sub("sup")}</msubsup>`;
      case "sPre": return `<mmultiscripts>${sub("e")}<mprescripts/>${sub("sub")}${sub("sup")}</mmultiscripts>`;
      case "d": {
        const beg = mval(n, "dPr", "begChr", "("), end = mval(n, "dPr", "endChr", ")"), sep = mval(n, "dPr", "sepChr", "|");
        const es = kids(n).filter((k) => k.localName === "e").map((k) => row(kids(k).map(convEl).join("")));
        const tall = es.some((x) => /<(mfrac|mtable|munder|mover|munderover|msqrt|mroot|msubsup|mmultiscripts)/.test(x));
        const f = (c) => (c ? `<mo fence="true" stretchy="${tall}" lspace="0" rspace="0">${hesc(c)}</mo>` : "");
        return row(f(beg) + es.join(`<mo stretchy="${tall}">${hesc(sep)}</mo>`) + f(end));
      }
      case "nary": {
        const chr = mval(n, "naryPr", "chr", "∫");
        const loc = mval(n, "naryPr", "limLoc", chr === "∫" || chr === "∬" || chr === "∭" || chr === "∮" ? "subSup" : "undOvr");
        const hs = onOff(mval(n, "naryPr", "subHide")) || isEmpty("sub");
        const hp = onOff(mval(n, "naryPr", "supHide")) || isEmpty("sup");
        const op = `<mo largeop="true" movablelimits="false"${"∫∬∭∮∯∰".includes(chr) ? ' class="int"' : ""}>${hesc(chr)}</mo>`;
        let o;
        if (hs && hp) o = op;
        else if (loc === "undOvr") o = hs ? `<mover>${op}${sub("sup")}</mover>` : hp ? `<munder>${op}${sub("sub")}</munder>` : `<munderover>${op}${sub("sub")}${sub("sup")}</munderover>`;
        else o = hs ? `<msup>${op}${sub("sup")}</msup>` : hp ? `<msub>${op}${sub("sub")}</msub>` : `<msubsup>${op}${sub("sub")}${sub("sup")}</msubsup>`;
        return row(o + sub("e"));
      }
      case "func": return row(sub("fName") + "<mo>&#x2061;</mo><mspace width=\"0.17em\"/>" + sub("e"));
      case "limLow": return `<munder>${sub("e")}${sub("lim")}</munder>`;
      case "limUpp": return `<mover>${sub("e")}${sub("lim")}</mover>`;
      case "acc": {
        const c = mval(n, "accPr", "chr", "\u0302");
        const e = sub("e");
        // một chữ (\hat x, \tilde x): dấu cỡ thường; nhiều chữ: dấu co giãn phủ cả nhóm (\widehat)
        const one = [...e.replace(/<[^>]+>/g, "")].length <= 1;
        const small = { "\u0302": "\u02c6", "\u0303": "\u02dc" }[c];
        // dấu mũ (\hat) một chữ: cũng vẽ mũ rộng hình mái nhà như \widehat (dấu ˆ nhỏ của phông trông rất xấu), rộng hơn chữ một chút
        if (one && c === "\u0302") return `<mrow class="wh one">${e}</mrow>`;
        if (one && small) return `<mover accent="true">${e}<mo stretchy="false">${small}</mo></mover>`;
        // nhiều chữ: vẽ dấu mũ / dấu ngã rộng bằng CSS (ổn định hơn dấu co giãn của trình duyệt)
        if (!one && small) return `<mrow class="${c === "\u0302" ? "wh" : "wt"}">${e}</mrow>`;
        if (c === "\u0305" || c === "\u0304" || c === "\u00af") return one ? `<mover accent="true">${e}<mo stretchy="false">\u00af</mo></mover>` : `<mrow class="ol">${e}</mrow>`;
        // véctơ: kẻ thân mũi tên bằng CSS + đầu mũi tên cố định (WebKit vẽ mũi tên co giãn lệch, đè chữ bên cạnh)
        if (c === "\u20d7") return `<mrow class="va"><mrow class="vh">${e}</mrow></mrow>`;
        return `<mover accent="true">${e}<mo stretchy="true">${hesc(ACC_VISIBLE[c] || c)}</mo></mover>`;
      }
      case "bar": {
        const pos = mval(n, "barPr", "pos", "bot");
        // gạch trên/dưới: kẻ bằng CSS phủ đúng bề rộng (dấu kết hợp U+0305 không co giãn được)
        return `<mrow class="${pos === "top" ? "ol" : "ul"}">${sub("e")}</mrow>`;
      }
      case "groupChr": {
        const c = mval(n, "groupChrPr", "chr", "⏟"), pos = mval(n, "groupChrPr", "pos", "bot");
        const mo = `<mo stretchy="true">${hesc(c)}</mo>`;
        return pos === "top" ? `<mover>${sub("e")}${mo}</mover>` : `<munder>${sub("e")}${mo}</munder>`;
      }
      case "m": {
        const jcs = [];
        const mcs = mkid(mkid(n, "mPr"), "mcs");
        for (const mc of kids(mcs)) {
          const cnt = +mval(mc, "mcPr", "count", "1") || 1, jc = mval(mc, "mcPr", "mcJc", "center");
          for (let i = 0; i < cnt; i++) jcs.push(jc);
        }
        const rows = kids(n).filter((k) => k.localName === "mr").map((mr) =>
          "<mtr>" + kids(mr).filter((k) => k.localName === "e").map((e, i) =>
            `<mtd displaystyle="true" style="text-align:${jcs[i] || "center"};padding:0.1em 0.4em">${kids(e).map(convEl).join("")}</mtd>`).join("") + "</mtr>");
        return `<mtable>${rows.join("")}</mtable>`;
      }
      case "eqArr": {
        const rows = kids(n).filter((k) => k.localName === "e").map((e) => {
          const cells = [[]];
          for (const k of kids(e)) {
            if (k.localName === "r" && runInfo(k).text === "&") { cells.push([]); continue; }
            cells[cells.length - 1].push(convEl(k));
          }
          return "<mtr>" + cells.map((c, i) => `<mtd displaystyle="true" style="text-align:${i % 2 ? "left" : "right"};padding:0.1em 0">${c.join("")}</mtd>`).join("") + "</mtr>";
        });
        return `<mtable>${rows.join("")}</mtable>`;
      }
      case "borderBox": return `<mrow style="border:1px solid currentColor;padding:0.1em">${sub("e")}</mrow>`;
      case "phant": return onOff(mval(n, "phantPr", "show", "1")) ? sub("e") : `<mphantom>${sub("e")}</mphantom>`;
      case "box": case "e": return row(kids(n).map(convEl).join(""));
      default:
        if (name.endsWith("Pr")) return "";
        return row(kids(n).map(convEl).join(""));
    }
  }
  return convEl(el);
}

// ------------------------------------------------------------ bảng ký hiệu LaTeX
const LX_SYM = {
  "−": "-", "≤": "\\le", "≥": "\\ge", "≠": "\\ne", "±": "\\pm", "∓": "\\mp", "×": "\\times", "÷": "\\div",
  "·": "\\cdot", "⋅": "\\cdot", "∞": "\\infty", "→": "\\to", "←": "\\leftarrow", "↔": "\\leftrightarrow",
  "⇒": "\\Rightarrow", "⇐": "\\Leftarrow", "⇔": "\\Leftrightarrow", "∈": "\\in", "∉": "\\notin", "∋": "\\ni",
  "⊂": "\\subset", "⊃": "\\supset", "⊆": "\\subseteq", "⊇": "\\supseteq", "⊄": "\\not\\subset", "∪": "\\cup", "∩": "\\cap",
  "∅": "\\emptyset", "∀": "\\forall", "∃": "\\exists", "∖": "\\setminus", "°": "\\degree", "∘": "\\circ",
  "′": "\\prime", "″": "\\prime\\prime", "⋯": "\\cdots", "…": "\\ldots", "⋮": "\\vdots", "⋱": "\\ddots",
  "≈": "\\approx", "≡": "\\equiv", "∼": "\\sim", "≃": "\\simeq", "≅": "\\cong", "∝": "\\propto",
  "∽": "\\backsim", "∦": "\\nparallel", "≢": "\\not\\equiv", "∥": "\\parallel", "⊥": "\\perp", "∠": "\\angle", "△": "\\triangle", "∆": "\\Delta", "∂": "\\partial", "∇": "\\nabla",
  "ℝ": "\\mathbb{R}", "ℕ": "\\mathbb{N}", "ℤ": "\\mathbb{Z}", "ℚ": "\\mathbb{Q}", "ℂ": "\\mathbb{C}",
  "α": "\\alpha", "β": "\\beta", "γ": "\\gamma", "δ": "\\delta", "ε": "\\varepsilon", "ϵ": "\\epsilon", "ζ": "\\zeta",
  "η": "\\eta", "θ": "\\theta", "ϑ": "\\vartheta", "ι": "\\iota", "κ": "\\kappa", "λ": "\\lambda", "μ": "\\mu", "ν": "\\nu",
  "ξ": "\\xi", "π": "\\pi", "ρ": "\\rho", "σ": "\\sigma", "τ": "\\tau", "υ": "\\upsilon", "φ": "\\varphi", "ϕ": "\\phi",
  "χ": "\\chi", "ψ": "\\psi", "ω": "\\omega", "Γ": "\\Gamma", "Δ": "\\Delta", "Θ": "\\Theta", "Λ": "\\Lambda",
  "Ξ": "\\Xi", "Π": "\\Pi", "Σ": "\\Sigma", "Φ": "\\Phi", "Ψ": "\\Psi", "Ω": "\\Omega",
  "{": "\\{", "}": "\\}", "%": "\\%", "#": "\\#", "&": "\\&", "_": "\\_", "\\": "\\backslash",
  "\u2009": "\\,", "\u200a": "\\,", "\u205f": "\\:", "\u2004": "\\;", "\u2003": "\\quad", "\u00a0": "~",
  "↑": "\\uparrow", "↓": "\\downarrow", "∧": "\\land", "∨": "\\lor", "¬": "\\neg", "≺": "\\prec", "≻": "\\succ",
  "⟨": "\\langle", "⟩": "\\rangle", "∣": "\\mid", "∗": "\\ast", "⋆": "\\star", "∑": "\\sum", "∏": "\\prod", "∫": "\\int",
};
const LX_CMD = {};
for (const [k, v] of Object.entries(LX_SYM)) if (!(v.slice(1) in LX_CMD) && v[0] === "\\" && !v.includes("{") && !v.slice(1).includes("\\")) LX_CMD[v.slice(1)] = k;
Object.assign(LX_CMD, { le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", to: "→", rightarrow: "→", epsilon: "ϵ",
  varepsilon: "ε", phi: "ϕ", varphi: "φ", lbrace: "{", rbrace: "}", vert: "|", Vert: "‖", lvert: "|", rvert: "|",
  cdot: "·", degree: "°", circ: "∘", prime: "′", infty: "∞", implies: "⇒", iff: "⇔", gets: "←", owns: "∋",
  bigcup: "⋃", bigcap: "⋂", iint: "∬", iiint: "∭", oint: "∮", coprod: "∐", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉",
  colon: ":", lt: "<", gt: ">", Delta: "Δ", dots: "…", ldots: "…", cdots: "⋯", longrightarrow: "⟶", Longrightarrow: "⟹",
  mapsto: "↦", nexists: "∄", varnothing: "∅", emptyset: "∅", backsim: "∽", nsubset: "⊄", nparallel: "∦", perp: "⊥", subsetneq: "⊊", not: "", backslash: "\\", ominus: "⊖", oplus: "⊕", otimes: "⊗",
  "{": "{", "}": "}", "|": "‖", "%": "%", "#": "#", "&": "&", "_": "_", "$": "$" });
const LX_FUNCS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "lg", "exp", "lim", "max", "min", "sup", "inf",
  "det", "gcd", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "deg", "dim", "ker", "arg", "Pr"]);

// ------------------------------------------------------------ OMML -> LaTeX
function lxText(s) {
  return s.replace(/[\\{}%#&_$^~]/g, (c) => ({ "\\": "\\backslash ", "~": "\\textasciitilde " }[c] || "\\" + c));
}
function lxRun(info) {
  const t = info.text;
  if (!t) return "";
  if (info.nor) return `\\text{${lxText(t)}}`;
  if (info.sty === "p" && /^\p{L}{2,}$/u.test(t)) return LX_FUNCS.has(t) ? `\\${t} ` : `\\operatorname{${t}}`;
  let out = "";
  for (const c of t) {
    if (LX_SYM[c]) { out += LX_SYM[c] + (/[a-zA-Z]$/.test(LX_SYM[c]) ? " " : ""); continue; }
    if (info.sty === "b" && /\p{L}/u.test(c)) { out += `\\mathbf{${c}}`; continue; }
    if (info.sty === "p" && /\p{L}/u.test(c) && !/[a-zA-Z]/.test(c) === false) { out += `\\mathrm{${c}}`; continue; }
    out += c;
  }
  return out;
}
const LX_FENCE = { "(": "(", ")": ")", "[": "[", "]": "]", "{": "\\{", "}": "\\}", "|": "|", "‖": "\\|", "⟨": "\\langle", "⟩": "\\rangle",
  "⌊": "\\lfloor", "⌋": "\\rfloor", "⌈": "\\lceil", "⌉": "\\rceil", "": "." };
const brace = (s) => (/^(\\[a-zA-Z]+ ?|[^\\{}\s])$/.test(s.trim()) ? s.trim() : `{${s}}`);

function ommlToLatex(root) {
  function conv(n) {
    const sub = (nm) => { const k = mkid(n, nm); return k ? kids(k).map(conv).join("") : ""; };
    const isEmpty = (nm) => !sub(nm).trim();
    switch (n.localName) {
      case "oMath": case "e": case "box": case "oMathPara": return kids(n).map(conv).join("");
      case "r": return lxRun(runInfo(n));
      case "f": {
        const t = mval(n, "fPr", "type", "bar");
        if (t === "lin" || t === "skw") return `${brace(sub("num"))}/${brace(sub("den"))}`;
        if (t === "noBar") return `\\binom{${sub("num")}}{${sub("den")}}`;
        return `\\frac{${sub("num")}}{${sub("den")}}`;
      }
      case "rad":
        return onOff(mval(n, "radPr", "degHide")) || isEmpty("deg") ? `\\sqrt{${sub("e")}}` : `\\sqrt[${sub("deg")}]{${sub("e")}}`;
      case "sSup": return `${brace(sub("e"))}^{${sub("sup")}}`;
      case "sSub": return `${brace(sub("e"))}_{${sub("sub")}}`;
      case "sSubSup": return `${brace(sub("e"))}_{${sub("sub")}}^{${sub("sup")}}`;
      case "sPre": return `{}_{${sub("sub")}}^{${sub("sup")}}${brace(sub("e"))}`;
      case "d": {
        const beg = mval(n, "dPr", "begChr", "("), end = mval(n, "dPr", "endChr", ")"), sep = mval(n, "dPr", "sepChr", "|");
        const es = kids(n).filter((k) => k.localName === "e");
        // hệ / hàm nhiều công thức: { + bảng + không có ngoặc phải -> cases
        if (beg === "{" && end === "" && es.length === 1) {
          const inner = kids(es[0]);
          if (inner.length === 1 && inner[0].localName === "m") return matrixLatex(inner[0], "cases");
        }
        const L = LX_FENCE[beg] !== undefined ? LX_FENCE[beg] : beg, R = LX_FENCE[end] !== undefined ? LX_FENCE[end] : end;
        return `\\left${L} ${es.map(conv).join(` \\middle${LX_FENCE[sep] || sep} `)} \\right${R}`;
      }
      case "nary": {
        const chr = mval(n, "naryPr", "chr", "∫");
        const cmd = { "∑": "\\sum", "∏": "\\prod", "∐": "\\coprod", "∫": "\\int", "∬": "\\iint", "∭": "\\iiint", "∮": "\\oint",
          "⋃": "\\bigcup", "⋂": "\\bigcap" }[chr] || chr;
        const isInt = /int/.test(cmd);
        const loc = mval(n, "naryPr", "limLoc", isInt ? "subSup" : "undOvr");
        let s = cmd + (isInt && loc === "undOvr" ? "\\limits" : "");
        if (!onOff(mval(n, "naryPr", "subHide")) && !isEmpty("sub")) s += `_{${sub("sub")}}`;
        if (!onOff(mval(n, "naryPr", "supHide")) && !isEmpty("sup")) s += `^{${sub("sup")}}`;
        return s + " " + sub("e");
      }
      case "func": return sub("fName") + " " + sub("e");
      case "fName": return kids(n).map(conv).join("");
      case "limLow": {
        const e = sub("e").trim();
        if (/^\\(lim|max|min|sup|inf)$/.test(e)) return `${e}_{${sub("lim")}}`;
        return `\\underset{${sub("lim")}}{${e}}`;
      }
      case "limUpp": return `\\overset{${sub("lim")}}{${sub("e")}}`;
      case "acc": {
        const c = mval(n, "accPr", "chr", "\u0302"), e = sub("e");
        const one = /^(\\[a-zA-Z]+ ?|.)$/u.test(e.trim());
        const cmd = { "\u20d7": one ? "\\vec" : "\\overrightarrow", "\u0302": one ? "\\hat" : "\\widehat", "\u0303": one ? "\\tilde" : "\\widetilde",
          "\u0307": "\\dot", "\u0308": "\\ddot", "\u0305": one ? "\\bar" : "\\overline", "\u0304": one ? "\\bar" : "\\overline",
          "\u00af": "\\overline", "\u20d6": "\\overleftarrow", "\u20e1": "\\overleftrightarrow" }[c];
        if (cmd) return `${cmd}{${e}}`;
        if (c === "\u0311" || c === "⌢" || c === "\u2322" || c === "\u23dc") return `\\overset{\\frown}{${e}}`;
        return `\\overset{${LX_SYM[c] || c}}{${e}}`;
      }
      case "bar": return mval(n, "barPr", "pos", "bot") === "top" ? `\\overline{${sub("e")}}` : `\\underline{${sub("e")}}`;
      case "groupChr": {
        const c = mval(n, "groupChrPr", "chr", "⏟"), pos = mval(n, "groupChrPr", "pos", "bot");
        if (c === "⏟") return `\\underbrace{${sub("e")}}`;
        if (c === "⏞") return `\\overbrace{${sub("e")}}`;
        return pos === "top" ? `\\overset{${LX_SYM[c] || c}}{${sub("e")}}` : `\\underset{${LX_SYM[c] || c}}{${sub("e")}}`;
      }
      case "m": return matrixLatex(n, "array");
      case "eqArr":
        return "\\begin{aligned}" + kids(n).filter((k) => k.localName === "e").map((e) =>
          kids(e).map((k) => (k.localName === "r" && runInfo(k).text === "&" ? "&" : conv(k))).join("")).join("\\\\") + "\\end{aligned}";
      case "borderBox": return `\\boxed{${sub("e")}}`;
      case "phant": return sub("e");
      case "sub": case "sup": case "num": case "den": case "deg": case "lim": return kids(n).map(conv).join("");
      default:
        if (n.localName.endsWith("Pr")) return "";
        return kids(n).map(conv).join("");
    }
  }
  function matrixLatex(n, env) {
    const jcs = [];
    for (const mc of kids(mkid(mkid(n, "mPr"), "mcs"))) {
      const cnt = +mval(mc, "mcPr", "count", "1") || 1, jc = mval(mc, "mcPr", "mcJc", "center");
      for (let i = 0; i < cnt; i++) jcs.push(jc[0] === "l" ? "l" : jc[0] === "r" ? "r" : "c");
    }
    const rows = kids(n).filter((k) => k.localName === "mr").map((mr) => kids(mr).filter((k) => k.localName === "e").map(conv));
    const ncol = Math.max(1, ...rows.map((r) => r.length));
    const body = rows.map((r) => r.join(" & ")).join("\\\\");
    if (env === "cases") return `\\begin{cases}${body}\\end{cases}`;
    let spec = "";
    for (let i = 0; i < ncol; i++) spec += jcs[i] || jcs[jcs.length - 1] || "c";
    return `\\begin{array}{${spec}}${body}\\end{array}`;
  }
  return conv(root).replace(/\s+/g, " ").trim();
}

// ------------------------------------------------------------ LaTeX -> OMML
const LX_NOT = { subset: "⊄", supset: "⊅", subseteq: "⊈", supseteq: "⊉", in: "∉", ni: "∌", equiv: "≢", parallel: "∦", mid: "∤", exists: "∄", sim: "≁", cong: "≇", approx: "≉", "=": "≠", "<": "≮", ">": "≯", le: "≰", ge: "≱", leq: "≰", geq: "≱" };
function latexToOmml(src) {
  src = src.replace(/\\not\s*(?:\\([a-zA-Z]+)|([=<>]))/g, (all, c, ch) => LX_NOT[c || ch] || all);
  const toks = [];
  const re = /\\([a-zA-Z]+)\s*|\\(.)|(\s+)|([\s\S])/gu;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) toks.push({ t: "cmd", v: m[1] });
    else if (m[2] !== undefined) toks.push({ t: "cmd", v: m[2] });
    else if (m[3]) toks.push({ t: "ws", v: m[3] });
    else toks.push({ t: "ch", v: m[4] });
  }
  let i = 0;
  const peek = () => toks[i];
  const skipWs = () => { while (toks[i] && toks[i].t === "ws") i++; };
  const RPR = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';
  const run = (text, sty) => `<m:r>${sty ? `<m:rPr><m:sty m:val="${sty}"/></m:rPr>` : ""}${RPR}<m:t xml:space="preserve">${xesc(text)}</m:t></m:r>`;
  const nrun = (text) => `<m:r><m:rPr><m:nor/></m:rPr><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/></w:rPr><m:t xml:space="preserve">${xesc(text)}</m:t></m:r>`;
  const REL = "=<>≤≥≠≈≡∼≃≅∈∉⊂⊃⊆⊇→⇒⇔←↔∥⊥";

  // đọc nội dung thô trong {...} (cho \text, \begin...)
  function rawGroup() {
    skipWs();
    if (!peek() || peek().v !== "{" || peek().t !== "ch") { const t = toks[i++]; return t ? (t.t === "cmd" ? "\\" + t.v : t.v) : ""; }
    i++;
    let depth = 1, s = "";
    while (i < toks.length) {
      const t = toks[i++];
      if (t.t === "ch" && t.v === "{") depth++;
      if (t.t === "ch" && t.v === "}" && --depth === 0) break;
      s += t.t === "cmd" ? (/^[a-zA-Z]+$/.test(t.v) ? "\\" + t.v + " " : "\\" + t.v) : t.v;
    }
    return s;
  }
  function textOf(raw) { return raw.replace(/\\([{}%#&_$ ])/g, "$1").replace(/\\textasciitilde ?/g, "~").replace(/\\backslash ?/g, "\\").replace(/~/g, "\u00a0"); }
  function optArg() {
    skipWs();
    if (peek() && peek().t === "ch" && peek().v === "[") {
      i++;
      const out = parseSeq((t) => t.t === "ch" && t.v === "]");
      i++;
      return out.map((a) => a.x).join("");
    }
    return null;
  }
  function arg() { // một đối số: {nhóm} hoặc một nguyên tử
    skipWs();
    const a = parseAtom();
    return a ? a.x : "";
  }
  function scripts(base) {
    let sub = null, sup = null;
    for (;;) {
      skipWs();
      const t = peek();
      if (t && t.t === "ch" && (t.v === "_" || t.v === "^")) {
        i++;
        const a = arg();
        if (t.v === "_") sub = a; else sup = (sup || "") + a;
      } else if (t && t.t === "ch" && t.v === "'") { i++; sup = (sup || "") + run("′"); }
      else break;
    }
    return { sub, sup };
  }
  function attach(base, sc) {
    const e = `<m:e>${base}</m:e>`;
    if (sc.sub !== null && sc.sup !== null) return `<m:sSubSup>${e}<m:sub>${sc.sub}</m:sub><m:sup>${sc.sup}</m:sup></m:sSubSup>`;
    if (sc.sub !== null) return `<m:sSub>${e}<m:sub>${sc.sub}</m:sub></m:sSub>`;
    if (sc.sup !== null) return `<m:sSup>${e}<m:sup>${sc.sup}</m:sup></m:sSup>`;
    return base;
  }
  function fenceChar() {
    skipWs();
    const t = toks[i++];
    if (!t) return "";
    if (t.t === "ch") return t.v === "." ? "" : t.v;
    const map = { "{": "{", "}": "}", "|": "‖", langle: "⟨", rangle: "⟩", lbrace: "{", rbrace: "}", vert: "|", Vert: "‖",
      lvert: "|", rvert: "|", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉" };
    return map[t.v] !== undefined ? map[t.v] : (LX_CMD[t.v] || "");
  }
  function envBody(name) {
    // trả về mảng hàng, mỗi hàng là mảng ô (OMML)
    const rows = [[]];
    let cell = [];
    for (;;) {
      const part = parseSeq((t) => (t.t === "ch" && t.v === "&") || (t.t === "cmd" && (t.v === "\\" || t.v === "end" || t.v === "cr")));
      cell.push(...part);
      const t = toks[i];
      if (!t) break;
      i++;
      if (t.t === "ch") { rows[rows.length - 1].push(cell); cell = []; continue; }
      if (t.v === "\\" || t.v === "cr") { rows[rows.length - 1].push(cell); cell = []; rows.push([]); continue; }
      rawGroup(); // \end{name}
      rows[rows.length - 1].push(cell);
      break;
    }
    const clean = rows.filter((r) => r.some((c) => c.length));
    return clean.map((r) => r.map((c) => joinSeq(c)));
  }
  function matrixXml(rows, jcs) {
    const ncol = Math.max(1, ...rows.map((r) => r.length));
    const mcs = [];
    for (let c = 0; c < ncol; c++) {
      const jc = { l: "left", r: "right" }[jcs[c] || jcs[jcs.length - 1]] || "center";
      if (mcs.length && mcs[mcs.length - 1].jc === jc) mcs[mcs.length - 1].n++; else mcs.push({ jc, n: 1 });
    }
    const mcx = mcs.map((m) => `<m:mc><m:mcPr><m:count m:val="${m.n}"/><m:mcJc m:val="${m.jc}"/></m:mcPr></m:mc>`).join("");
    const body = rows.map((r) => "<m:mr>" + Array.from({ length: ncol }, (_, c) => `<m:e>${r[c] || ""}</m:e>`).join("") + "</m:mr>").join("");
    return `<m:m><m:mPr><m:plcHide m:val="1"/><m:mcs>${mcx}</m:mcs></m:mPr>${body}</m:m>`;
  }
  const dxml = (b, e, inner) => `<m:d><m:dPr><m:begChr m:val="${xesc(b)}"/><m:endChr m:val="${xesc(e)}"/></m:dPr><m:e>${inner}</m:e></m:d>`;
  const accx = (c, e) => `<m:acc><m:accPr><m:chr m:val="${c}"/></m:accPr><m:e>${e}</m:e></m:acc>`;

  // Mỗi nguyên tử: {x: chuỗi OMML, k: loại} ; k: "op" toán tử, "rel" quan hệ, "func", "nary"...
  function parseAtom() {
    skipWs();
    const t = toks[i];
    if (!t) return null;
    if (t.t === "ch") {
      if (t.v === "{") {
        i++;
        const inner = parseSeq((x) => x.t === "ch" && x.v === "}");
        i++;
        return { x: joinSeq(inner), k: "grp" };
      }
      i++;
      if (/[0-9]/.test(t.v)) {
        let s = t.v;
        while (toks[i] && toks[i].t === "ch" && /[0-9.]/.test(toks[i].v) && !(toks[i].v === "." && !(toks[i + 1] && /[0-9]/.test(toks[i + 1].v)))) s += toks[i++].v;
        return { x: run(s), k: "num", s };
      }
      if (/\p{L}/u.test(t.v)) return { x: run(t.v), k: "var", ch: t.v };
      if (t.v === "~") return { x: run("\u00a0", "p"), k: "sp" };
      const c = t.v === "-" ? "−" : t.v === "*" ? "∗" : t.v;
      return { x: run(c, "p"), k: REL.includes(c) ? "rel" : "op", ch: c };
    }
    if (t.t !== "cmd") { i++; return null; }
    const c = t.v;
    i++;
    switch (c) {
      case "frac": case "dfrac": case "tfrac": case "cfrac": { const a = arg(), b = arg(); return { x: `<m:f><m:num>${a}</m:num><m:den>${b}</m:den></m:f>`, k: "frac" }; }
      case "binom": case "dbinom": { const a = arg(), b = arg(); return { x: dxml("(", ")", `<m:f><m:fPr><m:type m:val="noBar"/></m:fPr><m:num>${a}</m:num><m:den>${b}</m:den></m:f>`), k: "grp" }; }
      case "sqrt": {
        const n = optArg(), a = arg();
        return { x: n ? `<m:rad><m:deg>${n}</m:deg><m:e>${a}</m:e></m:rad>` : `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${a}</m:e></m:rad>`, k: "rad" };
      }
      case "left": {
        const b = fenceChar();
        const inner = parseSeq((x) => x.t === "cmd" && x.v === "right");
        i++;
        const e = fenceChar();
        return { x: dxml(b, e, joinSeq(inner)), k: "grp" };
      }
      case "right": return null;
      case "middle": { const f = fenceChar(); return { x: run(f, "p"), k: "op" }; }
      case "big": case "Big": case "bigg": case "Bigg": case "bigl": case "bigr": case "Bigl": case "Bigr": { const f = fenceChar(); return { x: run(f, "p"), k: "op" }; }
      case "begin": {
        const env = rawGroup().trim();
        let spec = "";
        if (env === "array") spec = rawGroup();
        const rows = envBody(env);
        const jcs = [...spec.replace(/[^lcr]/g, "")];
        if (env === "cases" || env === "dcases") return { x: dxml("{", "", matrixXml(rows, ["l", "l"])), k: "grp" };
        if (env === "aligned" || env === "align" || env === "align*" || env === "split" || env === "gathered") {
          const es = rows.map((r) => `<m:e>${r.join("<m:r><m:t>&amp;</m:t></m:r>")}</m:e>`).join("");
          return { x: `<m:eqArr>${es}</m:eqArr>`, k: "grp" };
        }
        const mx = matrixXml(rows, jcs.length ? jcs : ["c"]);
        const wrap = { pmatrix: ["(", ")"], bmatrix: ["[", "]"], Bmatrix: ["{", "}"], vmatrix: ["|", "|"], Vmatrix: ["‖", "‖"] }[env];
        return { x: wrap ? dxml(wrap[0], wrap[1], mx) : mx, k: "grp" };
      }
      case "end": rawGroup(); return null;
      case "text": case "textrm": case "mbox": case "textnormal": case "textit": case "textbf": case "hbox":
        return { x: nrun(textOf(rawGroup())), k: "text" };
      case "mathrm": case "operatorname": case "mathup": case "textup": {
        const raw = textOf(rawGroup()).replace(/\\,|\\ |\s/g, "");
        return { x: run(raw, "p"), k: c === "operatorname" ? "func" : "var" };
      }
      case "mathbf": case "boldsymbol": case "bm": { const raw = textOf(rawGroup()); return { x: run(raw, "b"), k: "var" }; }
      case "mathit": { const raw = textOf(rawGroup()); return { x: run(raw), k: "var" }; }
      case "mathbb": case "Bbb": {
        const raw = textOf(rawGroup()).trim();
        const bb = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", P: "ℙ" }[raw] || raw;
        return { x: run(bb, "p"), k: "var" };
      }
      case "vec": case "overrightarrow": return { x: accx("\u20d7", arg()), k: "acc" };
      case "overleftarrow": return { x: accx("\u20d6", arg()), k: "acc" };
      case "overleftrightarrow": return { x: accx("\u20e1", arg()), k: "acc" };
      case "hat": case "widehat": return { x: accx("\u0302", arg()), k: "acc" };
      case "tilde": case "widetilde": return { x: accx("\u0303", arg()), k: "acc" };
      case "dot": return { x: accx("\u0307", arg()), k: "acc" };
      case "ddot": return { x: accx("\u0308", arg()), k: "acc" };
      case "bar": return { x: accx("\u0305", arg()), k: "acc" };
      case "overline": return { x: `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${arg()}</m:e></m:bar>`, k: "acc" };
      case "underline": return { x: `<m:bar><m:barPr><m:pos m:val="bot"/></m:barPr><m:e>${arg()}</m:e></m:bar>`, k: "acc" };
      case "overset": case "stackrel": {
        skipWs();
        const save = i;
        const top = rawGroup().trim();
        if (top === "\\frown" || top === "\\frown " || top === "⌢") return { x: accx("\u0311", arg()), k: "acc" };
        i = save;
        const a = arg(), b = arg();
        return { x: `<m:limUpp><m:e>${b}</m:e><m:lim>${a}</m:lim></m:limUpp>`, k: "acc" };
      }
      case "underset": { const a = arg(), b = arg(); return { x: `<m:limLow><m:e>${b}</m:e><m:lim>${a}</m:lim></m:limLow>`, k: "acc" }; }
      case "overbrace": case "underbrace": {
        const top = c === "overbrace";
        const a = arg();
        let g = `<m:groupChr><m:groupChrPr><m:chr m:val="${top ? "⏞" : "⏟"}"/><m:pos m:val="${top ? "top" : "bot"}"/><m:vertJc m:val="${top ? "bot" : "top"}"/></m:groupChrPr><m:e>${a}</m:e></m:groupChr>`;
        const sc = scripts();
        const lab = top ? sc.sup : sc.sub;
        if (lab !== null) g = `<m:${top ? "limUpp" : "limLow"}><m:e>${g}</m:e><m:lim>${lab}</m:lim></m:${top ? "limUpp" : "limLow"}>`;
        return { x: g, k: "acc", noScript: true };
      }
      case "boxed": case "fbox": return { x: `<m:borderBox><m:e>${arg()}</m:e></m:borderBox>`, k: "grp" };
      case ",": case "thinspace": return { x: run("\u2009", "p"), k: "sp" };
      case ":": case ">": case "medspace": return { x: run("\u205f", "p"), k: "sp" };
      case ";": case "thickspace": return { x: run("\u2004", "p"), k: "sp" };
      case " ": return { x: run(" ", "p"), k: "sp" };
      case "quad": return { x: run("\u2003", "p"), k: "sp" };
      case "qquad": return { x: run("\u2003\u2003", "p"), k: "sp" };
      case "!": case "displaystyle": case "textstyle": case "limits": case "nolimits": case "left.": case "right.": return { x: "", k: "sp" };
      case "\\": return null;
    }
    const ML = { differentialD: "d", capitalDifferentialD: "D", exponentialE: "e", imaginaryI: "i", imaginaryJ: "j", lparen: "(", rparen: ")", lbrack: "[", rbrack: "]" };
    if (c in ML) return { x: run(ML[c], "p"), k: /[()[\]]/.test(ML[c]) ? "op" : "var" };
    if (c === "placeholder") { optArg(); rawGroup(); return { x: "", k: "sp" }; }
    if (c === "mathstrut" || c === "strut" || c === "relax" || c === "nonumber") return { x: "", k: "sp" };
    if (LX_FUNCS.has(c)) return { x: run(c, "p"), k: "func", name: c };
    if (["sum", "prod", "coprod", "int", "iint", "iiint", "oint", "bigcup", "bigcap"].includes(c)) return { x: "", k: "nary", chr: LX_CMD[c] || { sum: "∑", prod: "∏", int: "∫" }[c] };
    if (c in LX_CMD) {
      const ch = LX_CMD[c];
      if (/\p{L}/u.test(ch) && ch.length === 1 && /[α-ωϑϕϵ]/u.test(ch)) return { x: run(ch), k: "var", ch };
      return { x: run(ch, "p"), k: REL.includes(ch) ? "rel" : "op", ch };
    }
    return { x: run(c, "p"), k: "var" }; // lệnh chưa biết: in tên lệnh, không in dấu \\
  }

  // Đọc chuỗi nguyên tử tới khi gặp điều kiện dừng; xử lý chỉ số, hàm, toán tử lớn
  function parseSeq(stop) {
    const out = [];
    for (;;) {
      skipWs();
      const t = toks[i];
      if (!t || stop(t)) return out;
      if (t.t === "ch" && t.v === "}" ) { i++; continue; }
      if (t.t === "ch" && (t.v === "^" || t.v === "_" || t.v === "'")) {
        let prev = out.length ? out.pop() : { x: "", k: "grp" };
        if (prev.k === "num" && /[.,]/.test(prev.s)) { // TeX: chỉ số gắn vào chữ số cuối
          out.push({ x: run(prev.s.slice(0, -1)), k: "num", s: prev.s.slice(0, -1) });
          prev = { x: run(prev.s.slice(-1)), k: "num", s: prev.s.slice(-1) };
        }
        const sc = scripts();
        out.push({ x: attach(prev.x, sc), k: prev.k === "var" ? "var" : "grp" });
        continue;
      }
      const a = parseAtom();
      if (!a) continue;
      if (a.k === "nary") {
        const sc = scripts();
        const isInt = /[∫∬∭∮]/.test(a.chr);
        let lim = isInt ? "subSup" : "undOvr";
        const body = parseSeq((x) => stop(x) || (x.t === "ch" && (REL.includes(x.v) || x.v === "&")) || (x.t === "cmd" && (["le", "ge", "ne", "leq", "geq", "neq", "to", "Rightarrow", "Leftrightarrow", "in", "\\", "right", "end"].includes(x.v))));
        const hide = (sc.sub === null ? '<m:subHide m:val="1"/>' : "") + (sc.sup === null ? '<m:supHide m:val="1"/>' : "");
        out.push({ x: `<m:nary><m:naryPr><m:chr m:val="${a.chr}"/><m:limLoc m:val="${lim}"/>${hide}</m:naryPr><m:sub>${sc.sub || ""}</m:sub><m:sup>${sc.sup || ""}</m:sup><m:e>${joinSeq(body)}</m:e></m:nary>`, k: "nary" });
        continue;
      }
      if (a.k === "func") {
        const sc = scripts();
        let name = a.x;
        if (["lim", "max", "min", "sup", "inf"].includes(a.name) && sc.sub !== null) {
          name = `<m:limLow><m:e>${a.x}</m:e><m:lim>${sc.sub}</m:lim></m:limLow>`;
          if (sc.sup !== null) name = attach(name, { sub: null, sup: sc.sup });
        } else name = attach(a.x, sc);
        // đối số: nguyên tử kế tiếp (và ngoặc theo sau nếu là tên biến)
        skipWs();
        const nx = toks[i];
        if (nx && !stop(nx) && !(nx.t === "ch" && ("+-=<>,;&".includes(nx.v) || REL.includes(nx.v))) && !(nx.t === "cmd" && ["\\", "right", "end", "le", "ge", "ne", "to", "cdot", "times"].includes(nx.v))) {
          let argAtoms = [];
          let b = parseAtom();
          if (b) { const s2 = scripts(); b = { x: attach(b.x, s2), k: b.k }; argAtoms.push(b); }
          skipWs();
          if (b && b.k === "var" && toks[i] && toks[i].t === "cmd" && toks[i].v === "left") { const c2 = parseAtom(); if (c2) argAtoms.push(c2); }
          out.push({ x: `<m:func><m:fName>${name}</m:fName><m:e>${argAtoms.map((z) => z.x).join("")}</m:e></m:func>`, k: "grp" });
        } else out.push({ x: name, k: "grp" });
        continue;
      }
      out.push(a);
    }
  }
  function joinSeq(seq) { return seq.map((a) => a.x).join(""); }

  const body = joinSeq(parseSeq(() => false));
  return `<m:oMath>${body}</m:oMath>`;
}

;
// Vẽ ảnh WMF / EMF (hình vẽ trong đề: GeoGebra, MathType, Paint...) thành SVG để trình duyệt hiển thị.
// Hỗ trợ các lệnh GDI thường gặp: đường, đa giác, đường cong, cung/elip, chữ, ảnh bitmap, biến đổi toạ độ.

const SYMBOL_MAP = { 0x22: "∀", 0x24: "∃", 0x27: "∋", 0x2a: "∗", 0x2d: "−", 0x40: "≅", 0x41: "Α", 0x42: "Β", 0x43: "Χ", 0x44: "Δ", 0x45: "Ε", 0x46: "Φ", 0x47: "Γ",
  0x48: "Η", 0x49: "Ι", 0x4a: "ϑ", 0x4b: "Κ", 0x4c: "Λ", 0x4d: "Μ", 0x4e: "Ν", 0x4f: "Ο", 0x50: "Π", 0x51: "Θ", 0x52: "Ρ", 0x53: "Σ", 0x54: "Τ", 0x55: "Υ",
  0x56: "ς", 0x57: "Ω", 0x58: "Ξ", 0x59: "Ψ", 0x5a: "Ζ", 0x5c: "∴", 0x5e: "⊥", 0x61: "α", 0x62: "β", 0x63: "χ", 0x64: "δ", 0x65: "ε", 0x66: "φ", 0x67: "γ",
  0x68: "η", 0x69: "ι", 0x6a: "ϕ", 0x6b: "κ", 0x6c: "λ", 0x6d: "μ", 0x6e: "ν", 0x6f: "ο", 0x70: "π", 0x71: "θ", 0x72: "ρ", 0x73: "σ", 0x74: "τ", 0x75: "υ",
  0x76: "ϖ", 0x77: "ω", 0x78: "ξ", 0x79: "ψ", 0x7a: "ζ", 0x7e: "∼", 0xa1: "ϒ", 0xa2: "′", 0xa3: "≤", 0xa4: "⁄", 0xa5: "∞", 0xa6: "ƒ", 0xab: "↔", 0xac: "←",
  0xad: "↑", 0xae: "→", 0xaf: "↓", 0xb0: "°", 0xb1: "±", 0xb2: "″", 0xb3: "≥", 0xb4: "×", 0xb5: "∝", 0xb6: "∂", 0xb7: "•", 0xb8: "÷", 0xb9: "≠", 0xba: "≡",
  0xbb: "≈", 0xbc: "…", 0xc5: "⊕", 0xc6: "∅", 0xc7: "∩", 0xc8: "∪", 0xc9: "⊃", 0xca: "⊇", 0xcb: "⊄", 0xcc: "⊂", 0xcd: "⊆", 0xce: "∈", 0xcf: "∉", 0xd0: "∠",
  0xd1: "∇", 0xd6: "√", 0xd7: "⋅", 0xd8: "¬", 0xd9: "∧", 0xda: "∨", 0xdb: "⇔", 0xdc: "⇐", 0xdd: "⇑", 0xde: "⇒", 0xdf: "⇓", 0xe0: "◊", 0xe1: "〈", 0xf1: "〉",
  0xf2: "∫", 0xe5: "∑" };
const CP1252_HI = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

function mfColor(r, g, b) { return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""); }
function mfEsc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

class MfGdi {
  constructor(isEmf) {
    this.isEmf = isEmf;
    this.out = [];
    this.objs = [];
    this.stack = [];
    this.st = {
      mapMode: 1, wOrg: [0, 0], wExt: [1, 1], vOrg: [0, 0], vExt: [1, 1], xf: [1, 0, 0, 1, 0, 0],
      pen: { style: 0, width: 1, color: "#000000" }, brush: { style: 0, color: "#ffffff" },
      font: { height: -12, weight: 400, italic: false, underline: false, esc: 0, face: "Arial", charset: 0 },
      textColor: "#000000", bkMode: 2, bkColor: "#ffffff", align: 0, fillMode: 1, cur: [0, 0],
    };
    this.path = null;
    this.defs = [];
  }
  clone(s) { return JSON.parse(JSON.stringify(s)); }
  save() { this.stack.push(this.clone(this.st)); }
  restore(n) {
    if (n < 0) { for (let i = 0; i < -n - 1 && this.stack.length > 1; i++) this.stack.pop(); if (this.stack.length) this.st = this.stack.pop(); }
    else if (this.stack.length) { this.st = this.stack.pop(); }
  }
  // toạ độ logic -> toạ độ thiết bị
  pt(x, y) {
    const s = this.st, f = s.xf;
    let X = f[0] * x + f[2] * y + f[4], Y = f[1] * x + f[3] * y + f[5];
    if (!this.isEmf && this.frame && this.winSet) {
      X = this.frame[0] + (X - s.wOrg[0]) * this.frame[2] / (s.wExt[0] || 1);
      Y = this.frame[1] + (Y - s.wOrg[1]) * this.frame[3] / (s.wExt[1] || 1);
    }
    if (this.isEmf) {
      if (s.mapMode === 7 || s.mapMode === 8) {
        X = (X - s.wOrg[0]) * s.vExt[0] / (s.wExt[0] || 1) + s.vOrg[0];
        Y = (Y - s.wOrg[1]) * s.vExt[1] / (s.wExt[1] || 1) + s.vOrg[1];
      } else { X = X - s.wOrg[0] + s.vOrg[0]; Y = Y - s.wOrg[1] + s.vOrg[1]; }
    }
    return [X, Y];
  }
  scale() {
    const s = this.st, f = s.xf;
    let k = Math.sqrt(Math.abs(f[0] * f[3] - f[1] * f[2])) || 1;
    if (this.isEmf && (s.mapMode === 7 || s.mapMode === 8)) k *= Math.sqrt(Math.abs((s.vExt[0] / (s.wExt[0] || 1)) * (s.vExt[1] / (s.wExt[1] || 1))));
    if (!this.isEmf && this.frame && this.winSet) k *= Math.sqrt(Math.abs((this.frame[2] / (s.wExt[0] || 1)) * (this.frame[3] / (s.wExt[1] || 1))));
    return k;
  }
  strokeAttr() {
    const p = this.st.pen;
    if (p.style === 5) return 'stroke="none"';
    const w = Math.max(p.width * this.scale(), this.minStroke || 0.5);
    const dash = { 1: [6, 3], 2: [2, 2], 3: [6, 2, 2, 2], 4: [6, 2, 2, 2, 2, 2] }[p.style];
    return `stroke="${p.color}" stroke-width="${w.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.map((d) => (d * w).toFixed(2)).join(" ")}"` : ""}`;
  }
  fillAttr() {
    const b = this.st.brush;
    if (b.style === 1) return 'fill="none"';
    return `fill="${b.color}" fill-rule="${this.st.fillMode === 2 ? "nonzero" : "evenodd"}"`;
  }
  P(pts) { return pts.map(([x, y]) => this.pt(x, y).map((v) => v.toFixed(2)).join(",")).join(" "); }
  emit(s) { this.out.push(s); }
  shape(tag, attrs, fill) { this.emit(`<${tag} ${attrs} ${fill ? this.fillAttr() : 'fill="none"'} ${this.strokeAttr()}/>`); }
  // --- vẽ
  moveTo(x, y) { this.st.cur = [x, y]; if (this.path) this.path.push("M" + this.pt(x, y).map((v) => v.toFixed(2)).join(",")); }
  lineTo(x, y) {
    if (this.path) this.path.push("L" + this.pt(x, y).map((v) => v.toFixed(2)).join(","));
    else this.shape("polyline", `points="${this.P([this.st.cur, [x, y]])}"`, false);
    this.st.cur = [x, y];
  }
  polyline(pts) {
    if (!pts.length) return;
    if (this.path) { this.path.push("M" + this.P([pts[0]]) + " L" + this.P(pts.slice(1))); return; }
    this.shape("polyline", `points="${this.P(pts)}"`, false);
  }
  polylineTo(pts) {
    if (this.path) { this.path.push("L" + this.P(pts)); }
    else this.shape("polyline", `points="${this.P([this.st.cur, ...pts])}"`, false);
    if (pts.length) this.st.cur = pts[pts.length - 1];
  }
  polygon(pts) {
    if (!pts.length) return;
    if (this.path) { this.path.push("M" + this.P([pts[0]]) + " L" + this.P(pts.slice(1)) + " Z"); return; }
    this.shape("polygon", `points="${this.P(pts)}"`, true);
  }
  polyPolygon(polys) {
    const d = polys.filter((p) => p.length).map((p) => "M" + this.P([p[0]]) + " L" + this.P(p.slice(1)) + " Z").join(" ");
    if (this.path) { this.path.push(d); return; }
    this.shape("path", `d="${d}"`, true);
  }
  bezier(pts, to) {
    // pts: (điểm đầu nếu !to) + các bộ 3 điểm điều khiển
    let d = "";
    let rest = pts;
    if (!to) { d += "M" + this.P([pts[0]]); rest = pts.slice(1); }
    else if (!this.path) d += "M" + this.P([this.st.cur]);
    for (let i = 0; i + 2 < rest.length; i += 3) d += " C" + this.P(rest.slice(i, i + 3));
    if (rest.length) this.st.cur = rest[rest.length - 1];
    if (this.path) { this.path.push(d); return; }
    this.shape("path", `d="${d}"`, false);
  }
  closeFigure() { if (this.path) this.path.push("Z"); }
  beginPath() { this.path = []; }
  endPath() { this.donePath = this.path || []; this.path = null; }
  drawPath(stroke, fill) {
    const d = (this.donePath || []).join(" ");
    this.donePath = null;
    if (!d) return;
    this.emit(`<path d="${d}" ${fill ? this.fillAttr() : 'fill="none"'} ${stroke ? this.strokeAttr() : 'stroke="none"'}/>`);
  }
  rect(l, t, r, b, fill = true) {
    const [x1, y1] = this.pt(l, t), [x2, y2] = this.pt(r, b);
    if (this.path) { this.path.push(`M${x1},${y1} L${x2},${y1} L${x2},${y2} L${x1},${y2} Z`); return; }
    this.shape("rect", `x="${Math.min(x1, x2).toFixed(2)}" y="${Math.min(y1, y2).toFixed(2)}" width="${Math.abs(x2 - x1).toFixed(2)}" height="${Math.abs(y2 - y1).toFixed(2)}"`, fill);
  }
  ellipse(l, t, r, b) {
    const [x1, y1] = this.pt(l, t), [x2, y2] = this.pt(r, b);
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
    if (this.path) { this.path.push(`M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${2 * rx},0 a${rx},${ry} 0 1,0 ${-2 * rx},0`); return; }
    this.shape("ellipse", `cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}"`, true);
  }
  arc(l, t, r, b, xs, ys, xe, ye, kind) {
    // kind: arc | pie | chord ; GDI vẽ ngược chiều kim đồng hồ (theo toạ độ màn hình y xuống)
    const [x1, y1] = this.pt(l, t), [x2, y2] = this.pt(r, b);
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
    const [sx, sy] = this.pt(xs, ys), [ex, ey] = this.pt(xe, ye);
    const a1 = Math.atan2((sy - cy) / (ry || 1), (sx - cx) / (rx || 1)), a2 = Math.atan2((ey - cy) / (ry || 1), (ex - cx) / (rx || 1));
    const p1 = [cx + rx * Math.cos(a1), cy + ry * Math.sin(a1)], p2 = [cx + rx * Math.cos(a2), cy + ry * Math.sin(a2)];
    let sweep = a1 - a2; while (sweep <= 0) sweep += 2 * Math.PI;
    const large = sweep > Math.PI ? 1 : 0;
    let d = `M${p1[0].toFixed(2)},${p1[1].toFixed(2)} A${rx.toFixed(2)},${ry.toFixed(2)} 0 ${large},0 ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
    if (kind === "pie") d += ` L${cx.toFixed(2)},${cy.toFixed(2)} Z`;
    if (kind === "chord") d += " Z";
    if (this.path) { this.path.push(d); return; }
    this.shape("path", `d="${d}"`, kind !== "arc");
  }
  text(x, y, str, dx) {
    if (!str) return;
    const s = this.st, f = s.font;
    let [X, Y] = this.pt(x, y);
    if (s.align & 1) [X, Y] = this.pt(s.cur[0], s.cur[1]);
    const size = Math.max(1, Math.abs(f.height) * (f.height > 0 ? 0.87 : 1) * this.scale());
    const va = s.align & 0x18; // 0 top, 8 bottom, 24 baseline
    const ha = s.align & 6; // 0 left, 2 right, 6 center
    const face = /symbol/i.test(f.face) ? "Symbol" : f.face;
    let txt = str;
    if (f.charset === 2 || /symbol/i.test(f.face)) txt = [...str].map((c) => { const k = c.charCodeAt(0) & 0xff; return SYMBOL_MAP[k] || (k >= 0xf000 ? String.fromCharCode(k - 0xf000) : c); }).join("");
    const base = va === 24 ? "alphabetic" : va === 8 ? "text-after-edge" : "text-before-edge";
    const anchor = ha === 6 ? "middle" : ha === 2 ? "end" : "start";
    const rot = f.esc ? ` transform="rotate(${(-f.esc / 10).toFixed(1)} ${X.toFixed(2)} ${Y.toFixed(2)})"` : "";
    const fam = `${mfEsc(/symbol/i.test(face) ? "Times New Roman" : face)}, "Times New Roman", serif`;
    // khoảng cách từng ký tự (dx) -> đặt vị trí riêng để khớp bề rộng gốc
    let xs = "";
    if (dx && dx.length === [...str].length && anchor === "start" && !f.esc) {
      let acc = X; const k = this.scale() * (this.st.xf[0] >= 0 ? 1 : -1);
      const pos = []; for (const d of dx) { pos.push(acc.toFixed(2)); acc += d * k; }
      xs = ` x="${pos.join(" ")}"`;
    } else xs = ` x="${X.toFixed(2)}"`;
    const bg = s.bkMode === 2 ? "" : "";
    this.emit(`<text${xs} y="${Y.toFixed(2)}" font-family='${fam}' font-size="${size.toFixed(2)}" fill="${s.textColor}"${f.weight >= 600 ? ' font-weight="bold"' : ""}${f.italic ? ' font-style="italic"' : ""}${f.underline ? ' text-decoration="underline"' : ""} dominant-baseline="${base}" text-anchor="${anchor}" xml:space="preserve"${rot}>${mfEsc(txt)}</text>${bg}`);
  }
  image(dataUrl, dx, dy, dw, dh) {
    const [x1, y1] = this.pt(dx, dy), [x2, y2] = this.pt(dx + dw, dy + dh);
    this.emit(`<image href="${dataUrl}" x="${Math.min(x1, x2).toFixed(2)}" y="${Math.min(y1, y2).toFixed(2)}" width="${Math.abs(x2 - x1).toFixed(2)}" height="${Math.abs(y2 - y1).toFixed(2)}" preserveAspectRatio="none"/>`);
  }
}

// DIB (BITMAPINFO + bits) -> PNG data URL (cần canvas của trình duyệt)
function dibToDataUrl(u8, off, bmiSize, bitsOff, bitsSize) {
  try {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const hs = dv.getUint32(off, true);
    const w = dv.getInt32(off + 4, true), h0 = dv.getInt32(off + 8, true), bpp = dv.getUint16(off + 14, true), comp = dv.getUint32(off + 16, true);
    let clr = dv.getUint32(off + 32, true);
    const h = Math.abs(h0), topDown = h0 < 0;
    if (comp !== 0 && comp !== 3) return null;
    if (bpp <= 8 && !clr) clr = 1 << bpp;
    const pal = [];
    for (let i = 0; i < (bpp <= 8 ? clr : 0); i++) { const p = off + hs + i * 4; pal.push([u8[p + 2], u8[p + 1], u8[p]]); }
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"); const img = ctx.createImageData(w, h);
    const stride = Math.floor((w * bpp + 31) / 32) * 4;
    for (let y = 0; y < h; y++) {
      const row = bitsOff + (topDown ? y : h - 1 - y) * stride;
      for (let x = 0; x < w; x++) {
        let r, g, b, a = 255;
        if (bpp === 24) { const p = row + x * 3; b = u8[p]; g = u8[p + 1]; r = u8[p + 2]; }
        else if (bpp === 32) { const p = row + x * 4; b = u8[p]; g = u8[p + 1]; r = u8[p + 2]; }
        else if (bpp === 16) { const v = u8[row + x * 2] | (u8[row + x * 2 + 1] << 8); r = ((v >> 10) & 31) * 8; g = ((v >> 5) & 31) * 8; b = (v & 31) * 8; }
        else { const bit = x * bpp, byte = u8[row + (bit >> 3)], idx = (byte >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1); [r, g, b] = pal[idx] || [0, 0, 0]; }
        const q = (y * w + x) * 4; img.data[q] = r; img.data[q + 1] = g; img.data[q + 2] = b; img.data[q + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL("image/png");
  } catch (e) { return null; }
}

function metafileToSvg(buf, kind) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const isEmf = kind === "emf" || (u8.length > 44 && dv.getUint32(0, true) === 1 && dv.getUint32(40, true) === 0x464d4520);
  return isEmf ? renderEmf(u8, dv) : renderWmf(u8, dv);
}

function renderEmf(u8, dv) {
  const g = new MfGdi(true);
  const i32 = (o) => dv.getInt32(o, true), u32 = (o) => dv.getUint32(o, true), i16 = (o) => dv.getInt16(o, true), u16 = (o) => dv.getUint16(o, true);
  const bounds = [i32(8), i32(12), i32(16), i32(20)];
  const frame = [i32(24), i32(28), i32(32), i32(36)]; // 0,01 mm
  let p = 0, guard = 0;
  const stock = (h) => {
    const k = h & 0x7fffffff;
    const B = { 0: "#ffffff", 1: "#c0c0c0", 2: "#808080", 3: "#404040", 4: "#000000" };
    if (k in B) return { t: "brush", v: { style: 0, color: B[k] } };
    if (k === 5) return { t: "brush", v: { style: 1, color: "#000" } };
    if (k === 6) return { t: "pen", v: { style: 0, width: 1, color: "#ffffff" } };
    if (k === 7) return { t: "pen", v: { style: 0, width: 1, color: "#000000" } };
    if (k === 8) return { t: "pen", v: { style: 5, width: 0, color: "#000" } };
    return null;
  };
  const pts16 = (o, n) => { const a = []; for (let i = 0; i < n; i++) a.push([i16(o + i * 4), i16(o + i * 4 + 2)]); return a; };
  const pts32 = (o, n) => { const a = []; for (let i = 0; i < n; i++) a.push([i32(o + i * 8), i32(o + i * 8 + 4)]); return a; };
  const utf16 = (o, n) => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(u16(o + i * 2)); return s; };
  while (p + 8 <= u8.length && guard++ < 200000) {
    const type = u32(p), size = u32(p + 4);
    if (size < 8 || p + size > u8.length) break;
    const d = p + 8;
    try {
      switch (type) {
        case 14: p = u8.length; continue; // EOF
        case 9: g.st.wExt = [i32(d), i32(d + 4)]; break;
        case 10: g.st.wOrg = [i32(d), i32(d + 4)]; break;
        case 11: g.st.vExt = [i32(d), i32(d + 4)]; break;
        case 12: g.st.vOrg = [i32(d), i32(d + 4)]; break;
        case 17: g.st.mapMode = u32(d); break;
        case 18: g.st.bkMode = u32(d); break;
        case 19: g.st.fillMode = u32(d); break;
        case 22: g.st.align = u32(d); break;
        case 24: g.st.textColor = mfColor(u8[d], u8[d + 1], u8[d + 2]); break;
        case 25: g.st.bkColor = mfColor(u8[d], u8[d + 1], u8[d + 2]); break;
        case 27: g.moveTo(i32(d), i32(d + 4)); break;
        case 33: g.save(); break;
        case 34: g.restore(i32(d)); break;
        case 35: g.st.xf = [0, 4, 8, 12, 16, 20].map((k) => dv.getFloat32(d + k, true)); break;
        case 36: {
          const m = [0, 4, 8, 12, 16, 20].map((k) => dv.getFloat32(d + k, true)), mode = u32(d + 24), c = g.st.xf;
          const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
          if (mode === 1) g.st.xf = [1, 0, 0, 1, 0, 0];
          else if (mode === 2) g.st.xf = mul(m, c);
          else if (mode === 3) g.st.xf = mul(c, m);
          else if (mode === 4) g.st.xf = m;
          break;
        }
        case 37: { const h = u32(d); const o = h & 0x80000000 ? stock(h) : g.objs[h]; if (o) { if (o.t === "pen") g.st.pen = o.v; else if (o.t === "brush") g.st.brush = o.v; else if (o.t === "font") g.st.font = o.v; } break; }
        case 38: g.objs[u32(d)] = { t: "pen", v: { style: u32(d + 4) & 0xf, width: i32(d + 8) || 1, color: mfColor(u8[d + 16], u8[d + 17], u8[d + 18]) } }; break;
        case 95: g.objs[u32(d)] = { t: "pen", v: { style: u32(d + 20) & 0xf, width: u32(d + 24) || 1, color: mfColor(u8[d + 32], u8[d + 33], u8[d + 34]) } }; break;
        case 39: g.objs[u32(d)] = { t: "brush", v: { style: u32(d + 4), color: mfColor(u8[d + 8], u8[d + 9], u8[d + 10]) } }; break;
        case 93: case 94: g.objs[u32(d)] = { t: "brush", v: { style: 0, color: "#808080" } }; break; // brush mẫu/ảnh: xám
        case 40: delete g.objs[u32(d)]; break;
        case 82: {
          const lf = d + 4;
          g.objs[u32(d)] = { t: "font", v: { height: i32(lf), esc: i32(lf + 8), weight: i32(lf + 16), italic: !!u8[lf + 20], underline: !!u8[lf + 21], charset: u8[lf + 23], face: utf16(lf + 28, 32).replace(/\0.*$/, "") || "Arial" } };
          break;
        }
        case 42: g.ellipse(i32(d), i32(d + 4), i32(d + 8), i32(d + 12)); break;
        case 43: g.rect(i32(d), i32(d + 4), i32(d + 8), i32(d + 12)); break;
        case 44: g.rect(i32(d), i32(d + 4), i32(d + 8), i32(d + 12)); break;
        case 45: case 46: case 47: case 55:
          g.arc(i32(d), i32(d + 4), i32(d + 8), i32(d + 12), i32(d + 16), i32(d + 20), i32(d + 24), i32(d + 28), type === 46 ? "chord" : type === 47 ? "pie" : "arc"); break;
        case 54: g.lineTo(i32(d), i32(d + 4)); break;
        case 2: case 3: case 4: case 5: case 6: { // 32-bit: bezier, polygon, polyline, bezierto, polylineto
          const n = u32(d + 16), pts = pts32(d + 20, n);
          if (type === 2) g.bezier(pts, false); else if (type === 3) g.polygon(pts); else if (type === 4) g.polyline(pts); else if (type === 5) g.bezier(pts, true); else g.polylineTo(pts);
          break;
        }
        case 85: case 86: case 87: case 88: case 89: {
          const n = u32(d + 16), pts = pts16(d + 20, n);
          if (type === 85) g.bezier(pts, false); else if (type === 86) g.polygon(pts); else if (type === 87) g.polyline(pts); else if (type === 88) g.bezier(pts, true); else g.polylineTo(pts);
          break;
        }
        case 7: case 8: case 90: case 91: { // polypolyline / polypolygon (32 & 16 bit)
          const nP = u32(d + 16), total = u32(d + 20);
          const counts = []; for (let i = 0; i < nP; i++) counts.push(u32(d + 24 + i * 4));
          const base = d + 24 + nP * 4;
          const all = type >= 90 ? pts16(base, total) : pts32(base, total);
          const polys = []; let k = 0; for (const c of counts) { polys.push(all.slice(k, k + c)); k += c; }
          if (type === 8 || type === 91) g.polyPolygon(polys); else polys.forEach((pl) => g.polyline(pl));
          break;
        }
        case 59: g.beginPath(); break;
        case 60: g.endPath(); break;
        case 61: g.closeFigure(); break;
        case 62: g.drawPath(false, true); break;
        case 63: g.drawPath(true, true); break;
        case 64: g.drawPath(true, false); break;
        case 68: g.path = null; g.donePath = null; break;
        case 67: g.donePath = null; break; // chọn đường cắt: bỏ qua
        case 83: case 84: { // EXTTEXTOUTA / W
          const t = d + 28; // EMRTEXT
          const rx = i32(t), ry = i32(t + 4), n = u32(t + 8), offStr = u32(t + 12), offDx = u32(t + 36);
          const str = type === 84 ? utf16(p + offStr, n) : [...u8.subarray(p + offStr, p + offStr + n)].map((c) => (c >= 0x80 && c < 0xa0 ? CP1252_HI[c - 0x80] : String.fromCharCode(c))).join("");
          const dx = []; if (offDx && offDx + n * 4 <= size) for (let i = 0; i < n; i++) dx.push(i32(p + offDx + i * 4));
          g.text(rx, ry, str, dx);
          break;
        }
        case 76: case 77: case 81: { // BITBLT, STRETCHBLT, STRETCHDIBITS
          if (type === 81) {
            const xD = i32(d + 16), yD = i32(d + 20), offBmi = u32(d + 40), cbBmi = u32(d + 44), offBits = u32(d + 48), cbBits = u32(d + 52), cxD = i32(d + 64), cyD = i32(d + 68);
            if (cbBmi) { const url = dibToDataUrl(u8, p + offBmi, cbBmi, p + offBits, cbBits); if (url) g.image(url, xD, yD, cxD, cyD); }
          } else {
            const xD = i32(d + 16), yD = i32(d + 20), cx = i32(d + 24), cy = i32(d + 28), rop = u32(d + 32);
            const offBmi = u32(d + 76), cbBmi = u32(d + 80), offBits = u32(d + 84), cbBits = u32(d + 88);
            if (cbBmi) { const url = dibToDataUrl(u8, p + offBmi, cbBmi, p + offBits, cbBits); if (url) g.image(url, xD, yD, cx, cy); }
            else if (rop === 0x00f00021) g.rect(xD, yD, xD + cx, yD + cy); // PATCOPY: tô bằng brush
          }
          break;
        }
        default: break;
      }
    } catch (e) { /* bỏ qua bản ghi lỗi */ }
    p += size;
  }
  let [l, t, r, b] = bounds;
  if (r <= l || b <= t) { l = 0; t = 0; r = 100; b = 100; }
  const wmm = (frame[2] - frame[0]) / 100, hmm = (frame[3] - frame[1]) / 100;
  return { svg: wrapSvg(g, l, t, r - l + 1, b - t + 1), wPx: wmm > 0 ? (wmm * 96) / 25.4 : r - l, hPx: hmm > 0 ? (hmm * 96) / 25.4 : b - t };
}

function renderWmf(u8, dv) {
  const g = new MfGdi(false);
  const i16 = (o) => dv.getInt16(o, true), u16 = (o) => dv.getUint16(o, true), u32 = (o) => dv.getUint32(o, true);
  let p = 0, bbox = null, inch = 1440;
  if (u32(0) === 0x9ac6cdd7) {
    bbox = [i16(6), i16(8), i16(10), i16(12)]; inch = u16(14) || 1440; p = 22; g.minStroke = (inch / 96) * 0.8;
    g.frame = [Math.min(bbox[0], bbox[2]), Math.min(bbox[1], bbox[3]), Math.abs(bbox[2] - bbox[0]), Math.abs(bbox[3] - bbox[1])];
  }
  const hdrWords = u16(p + 2);
  p += hdrWords * 2;
  const table = [];
  const addObj = (o) => { let i = 0; while (table[i]) i++; table[i] = o; };
  const colorAt = (o) => mfColor(u8[o], u8[o + 1], u8[o + 2]);
  const decode = (bytes, charset) => {
    if (charset === 2) return [...bytes].map((c) => SYMBOL_MAP[c] || String.fromCharCode(c)).join("");
    if (charset === 163) { // tiếng Việt (cp1258) – ký tự cơ bản
      const V = { 0xc3: "Ă", 0xe3: "ă", 0xd5: "Ơ", 0xf5: "ơ", 0xdd: "Ư", 0xfd: "ư", 0xd0: "Đ", 0xf0: "đ" };
      return [...bytes].map((c) => V[c] || (c >= 0x80 && c < 0xa0 ? CP1252_HI[c - 0x80] : String.fromCharCode(c))).join("");
    }
    return [...bytes].map((c) => (c >= 0x80 && c < 0xa0 ? CP1252_HI[c - 0x80] : String.fromCharCode(c))).join("");
  };
  let guard = 0;
  while (p + 6 <= u8.length && guard++ < 200000) {
    const size = u32(p) * 2, fn = u16(p + 4), d = p + 6;
    if (size < 6) break;
    try {
      switch (fn) {
        case 0x0000: p = u8.length; continue;
        case 0x0103: g.st.mapMode = u16(d); break;
        case 0x0102: g.st.bkMode = u16(d); break;
        case 0x0201: g.st.bkColor = colorAt(d); break;
        case 0x0209: g.st.textColor = colorAt(d); break;
        case 0x012e: g.st.align = u16(d); break;
        case 0x0106: g.st.fillMode = u16(d); break;
        case 0x020b: g.st.wOrg = [i16(d + 2), i16(d)]; break;
        case 0x020c: g.st.wExt = [i16(d + 2), i16(d)]; g.winSet = true; break;
        case 0x020d: g.st.vOrg = [i16(d + 2), i16(d)]; break;
        case 0x020e: g.st.vExt = [i16(d + 2), i16(d)]; break;
        case 0x0214: g.moveTo(i16(d + 2), i16(d)); break;
        case 0x0213: g.lineTo(i16(d + 2), i16(d)); break;
        case 0x0325: case 0x0324: {
          const n = i16(d), pts = []; for (let i = 0; i < n; i++) pts.push([i16(d + 2 + i * 4), i16(d + 4 + i * 4)]);
          if (fn === 0x0324) g.polygon(pts); else g.polyline(pts);
          break;
        }
        case 0x0538: {
          const nP = u16(d), counts = []; for (let i = 0; i < nP; i++) counts.push(u16(d + 2 + i * 2));
          let o = d + 2 + nP * 2; const polys = [];
          for (const c of counts) { const pl = []; for (let i = 0; i < c; i++) pl.push([i16(o + i * 4), i16(o + i * 4 + 2)]); polys.push(pl); o += c * 4; }
          g.polyPolygon(polys);
          break;
        }
        case 0x0418: g.ellipse(i16(d + 6), i16(d + 4), i16(d + 2), i16(d)); break;
        case 0x041b: g.rect(i16(d + 6), i16(d + 4), i16(d + 2), i16(d)); break;
        case 0x061c: g.rect(i16(d + 10), i16(d + 8), i16(d + 6), i16(d + 4)); break;
        case 0x0817: case 0x081a: case 0x0830:
          g.arc(i16(d + 14), i16(d + 12), i16(d + 10), i16(d + 8), i16(d + 6), i16(d + 4), i16(d + 2), i16(d), fn === 0x081a ? "pie" : fn === 0x0830 ? "chord" : "arc"); break;
        case 0x012d: { const o = table[u16(d)]; if (o) { if (o.t === "pen") g.st.pen = o.v; else if (o.t === "brush") g.st.brush = o.v; else if (o.t === "font") g.st.font = o.v; } break; }
        case 0x01f0: table[u16(d)] = null; break;
        case 0x02fa: addObj({ t: "pen", v: { style: u16(d) & 0xf, width: i16(d + 2) || 1, color: colorAt(d + 6) } }); break;
        case 0x02fc: addObj({ t: "brush", v: { style: u16(d), color: colorAt(d + 2) } }); break;
        case 0x02fb: {
          let face = ""; for (let i = 0; i < 32 && u8[d + 18 + i]; i++) face += String.fromCharCode(u8[d + 18 + i]);
          addObj({ t: "font", v: { height: i16(d), esc: i16(d + 4), weight: i16(d + 8), italic: !!u8[d + 10], underline: !!u8[d + 11], charset: u8[d + 13], face: face || "Arial" } });
          break;
        }
        case 0x00f7: case 0x01f9: case 0x0142: case 0x06ff: addObj({ t: "other" }); break;
        case 0x0521: { const n = i16(d); const s = decode(u8.subarray(d + 2, d + 2 + n), g.st.font.charset); const o = d + 2 + n + (n & 1); g.text(i16(o + 2), i16(o), s); break; }
        case 0x0a32: {
          const y = i16(d), x = i16(d + 2), n = i16(d + 4), opt = u16(d + 6);
          let o = d + 8 + (opt & 6 ? 8 : 0);
          const s = decode(u8.subarray(o, o + n), g.st.font.charset);
          o += n + (n & 1);
          const dx = []; if (o + n * 2 <= p + size) for (let i = 0; i < n; i++) dx.push(i16(o + i * 2));
          g.text(x, y, s, dx.length === n ? dx : null);
          break;
        }
        case 0x001e: g.save(); break;
        case 0x0127: g.restore(i16(d)); break;
        case 0x0f43: { // STRETCHDIB
          const dh = i16(d + 14), dw = i16(d + 16), dy = i16(d + 18), dxx = i16(d + 20);
          const bmi = d + 22, hs = u32(bmi), bpp = u16(bmi + 14); let clr = u32(bmi + 32); if (bpp <= 8 && !clr) clr = 1 << bpp;
          const bits = bmi + hs + (bpp <= 8 ? clr * 4 : 0);
          const url = dibToDataUrl(u8, bmi, 0, bits, p + size - bits); if (url) g.image(url, dxx, dy, dw, dh);
          break;
        }
        case 0x0b41: case 0x0940: { // DIBSTRETCHBLT / DIBBITBLT
          const isStretch = fn === 0x0b41;
          const hasBmp = size > 6 + (isStretch ? 22 : 18) + 2;
          if (hasBmp) {
            const dh = i16(d + (isStretch ? 14 : 10)), dw = i16(d + (isStretch ? 16 : 12)), dy = i16(d + (isStretch ? 18 : 14)), dxx = i16(d + (isStretch ? 20 : 16));
            const bmi = d + (isStretch ? 22 : 18), hs = u32(bmi), bpp = u16(bmi + 14); let clr = u32(bmi + 32); if (bpp <= 8 && !clr) clr = 1 << bpp;
            const bits = bmi + hs + (bpp <= 8 ? clr * 4 : 0);
            const url = dibToDataUrl(u8, bmi, 0, bits, p + size - bits); if (url) g.image(url, dxx, dy, dw, dh);
          }
          break;
        }
        default: break;
      }
    } catch (e) { /* bỏ qua */ }
    p += size;
  }
  let l, t, w, h;
  if (bbox) { l = Math.min(bbox[0], bbox[2]); t = Math.min(bbox[1], bbox[3]); w = Math.abs(bbox[2] - bbox[0]); h = Math.abs(bbox[3] - bbox[1]); }
  else { l = g.st.wOrg[0]; t = g.st.wOrg[1]; w = g.st.wExt[0]; h = g.st.wExt[1]; }
  // hệ toạ độ lật (ext âm)
  if (w < 0) { l += w; w = -w; }
  if (h < 0) { t += h; h = -h; }
  return { svg: wrapSvg(g, l, t, w || 100, h || 100), wPx: bbox ? (w / inch) * 96 : w, hPx: bbox ? (h / inch) * 96 : h };
}

function wrapSvg(g, x, y, w, h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" overflow="hidden">${g.out.join("")}</svg>`;
}

;
// Đọc .docx -> HTML soạn thảo được; và dựng lại .docx từ HTML.
// Nguyên tắc: đoạn nào không bị sửa thì giữ nguyên XML gốc.
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const NS_O = "urn:schemas-microsoft-com:office:office";
const NS_V = "urn:schemas-microsoft-com:vml";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const EQ_PROGIDS = ["Equation.DSMT", "Equation.3", "Equation.Ribbit"];
const MT_SHAPETYPE = '<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>';

const wkid = (el, name) => { if (el) for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.localName === name && n.namespaceURI === NS_W) return n; return null; };
const wkids = (el, name) => kids(el).filter((k) => k.localName === name && k.namespaceURI === NS_W);
const wattr = (el, name) => (el ? el.getAttributeNS(NS_W, name) : null);
const wOn = (el) => { if (!el) return undefined; const v = wattr(el, "val"); return v === null || v === "" || !(v === "0" || v === "false" || v === "off" || v === "none"); };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const twPx = (tw) => (+tw || 0) / 15;

function parseXml(str) {
  const d = new DOMParser().parseFromString(str, "application/xml");
  const err = d.getElementsByTagName("parsererror")[0];
  if (err) throw new Error("XML hỏng: " + err.textContent.slice(0, 200));
  return d;
}
const fragNS = `xmlns:w="${NS_W}" xmlns:m="${NS_M}" xmlns:r="${NS_R}"`;
function parseFrag(doc, xml) {
  const d = parseXml(`<x ${fragNS}>${xml}</x>`);
  return doc.importNode(d.documentElement.firstElementChild || kids(d.documentElement)[0], true);
}

// ------------------------------------------------------------- thuộc tính chữ / đoạn
function readRpr(rpr, into) {
  const o = into || {};
  if (!rpr) return o;
  for (const k of kids(rpr)) {
    switch (k.localName) {
      case "b": o.b = wOn(k); break;
      case "i": o.i = wOn(k); break;
      case "u": o.u = wattr(k, "val") !== "none" && wattr(k, "val") !== null ? true : wOn(k); break;
      case "strike": case "dstrike": o.s = wOn(k); break;
      case "caps": o.caps = wOn(k); break;
      case "smallCaps": o.sc = wOn(k); break;
      case "vanish": o.hide = wOn(k); break;
      case "color": { const v = wattr(k, "val"); if (v && v !== "auto") o.color = "#" + v; else if (v === "auto") o.color = null; break; }
      case "sz": o.sz = +wattr(k, "val") / 2; break;
      case "highlight": { const v = wattr(k, "val"); o.hl = v && v !== "none" ? v : null; break; }
      case "shd": { const f = wattr(k, "fill"); if (f && f !== "auto") o.hl = "#" + f; break; }
      case "vertAlign": { const v = wattr(k, "val"); o.va = v === "superscript" ? "sup" : v === "subscript" ? "sub" : null; break; }
      case "rFonts": { const f = wattr(k, "ascii") || wattr(k, "hAnsi"); const th = wattr(k, "asciiTheme") || wattr(k, "hAnsiTheme"); if (f) o.font = f; else if (th) o.fontTheme = th; break; }
      case "rStyle": o.rStyle = wattr(k, "val"); break;
    }
  }
  return o;
}
// đầu/chân trang: dựng các đoạn có tab (Trái \t Giữa \t Phải) theo đúng điểm dừng tab của Word
function hfTabs(html) {
  if (!html.includes('class="tab')) return html;
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  for (const p of Array.from(tpl.content.querySelectorAll("p"))) {
    const tabs = Array.from(p.querySelectorAll(".tab")).filter((t) => t.closest("p") === p);
    if (!tabs.length) continue;
    const stops = (p.dataset.tabs || "").split(",").filter(Boolean).map((s) => { const [pos, k] = s.split(":"); return { pos: +pos, k }; });
    const doc = p.ownerDocument;
    const segs = [];
    let from = doc.createRange(); from.setStart(p, 0);
    for (const t of tabs) {
      const r = from.cloneRange(); r.setEndBefore(t);
      segs.push(r.cloneContents());
      from = doc.createRange(); from.setStartAfter(t);
    }
    from.setEnd(p, p.childNodes.length);
    segs.push(from.cloneContents());
    p.innerHTML = "";
    p.style.position = "relative"; p.style.minHeight = "1.2em"; p.style.textAlign = "left";
    segs.forEach((frag, i) => {
      const sp = doc.createElement("span");
      sp.appendChild(frag);
      if (i > 0) {
        const st = stops[i - 1] || { pos: 48 * i, k: "l" };
        sp.style.cssText = `position:absolute;top:0;white-space:nowrap;left:${st.pos}px;` + (st.k === "c" ? "transform:translateX(-50%)" : st.k === "r" ? "transform:translateX(-100%)" : "");
      }
      p.appendChild(sp);
    });
  }
  return tpl.innerHTML;
}

function readPpr(ppr, into) {
  const o = into || {};
  if (!ppr) return o;
  for (const k of kids(ppr)) {
    switch (k.localName) {
      case "jc": { const v = wattr(k, "val"); o.jc = { both: "justify", distribute: "justify", start: "left", end: "right" }[v] || v; break; }
      case "ind": {
        const g = (a) => wattr(k, a);
        if (g("left") !== null || g("start") !== null) o.indL = twPx(g("left") ?? g("start"));
        if (g("right") !== null || g("end") !== null) o.indR = twPx(g("right") ?? g("end"));
        if (g("firstLine") !== null) { o.first = twPx(g("firstLine")); o.hang = 0; }
        if (g("hanging") !== null) { o.hang = twPx(g("hanging")); o.first = 0; }
        break;
      }
      case "spacing": {
        const g = (a) => wattr(k, a);
        if (g("before") !== null) o.before = twPx(g("before"));
        if (g("after") !== null) o.after = twPx(g("after"));
        if (g("line") !== null) { o.line = +g("line"); o.lineRule = g("lineRule") || "auto"; }
        break;
      }
      case "tabs": {
        const t = (o.tabs || []).slice();
        for (const tab of wkids(k, "tab")) {
          const pos = twPx(wattr(tab, "pos")), val = wattr(tab, "val");
          const idx = t.findIndex((x) => Math.abs(x.pos - pos) < 0.5);
          if (val === "clear") { if (idx >= 0) t.splice(idx, 1); continue; }
          const e = { pos, val: val === "start" ? "left" : val === "end" ? "right" : val, leader: wattr(tab, "leader") };
          if (idx >= 0) t[idx] = e; else t.push(e);
        }
        o.tabs = t.sort((a, b) => a.pos - b.pos);
        break;
      }
      case "numPr": { const n = wkid(k, "numId"), l = wkid(k, "ilvl"); if (n) o.numId = wattr(n, "val"); if (l) o.ilvl = +wattr(l, "val"); break; }
      case "pStyle": o.pStyle = wattr(k, "val"); break;
      case "pageBreakBefore": o.pbb = wOn(k); break;
      case "shd": { const f = wattr(k, "fill"); if (f && f !== "auto") o.bg = "#" + f; break; }
      case "pBdr": {
        for (const side of ["top", "bottom", "left", "right"]) {
          const b = wkid(k, side);
          if (!b) continue;
          const v = wattr(b, "val");
          if (!v || v === "nil" || v === "none") { o["bd_" + side] = null; continue; }
          const c = wattr(b, "color");
          o["bd_" + side] = { w: Math.max(1, Math.round(((+wattr(b, "sz") || 4) / 8) * 1.333)), c: c && c !== "auto" ? "#" + c : "#000", st: /double/.test(v) ? "double" : /dash|dot/.test(v) ? "dashed" : "solid", sp: (+wattr(b, "space") || 1) * 1.333 };
        }
        break;
      }
    }
  }
  return o;
}

class DocxDoc {
  constructor() { this.nodes = []; this.eqs = new Map(); this.eqSeq = 0; this.urls = []; }

  async load(file, onProgress, opts = {}) {
    const t0 = performance.now();
    const say = (s) => onProgress && onProgress(s);
    this.name = file.name || "tai-lieu.docx";
    say("Đang giải nén…");
    this.zip = await JSZip.loadAsync(file);
    const main = this.mainPart();
    this.part = main;
    this.doc = parseXml(await this.zip.file(main).async("string"));
    this.relsPath = main.replace(/([^/]+)$/, "_rels/$1.rels");
    this.rels = this.zip.file(this.relsPath) ? parseXml(await this.zip.file(this.relsPath).async("string")) : null;
    this.relMap = {};
    if (this.rels) for (const r of kids(this.rels.documentElement)) this.relMap[r.getAttribute("Id")] = { target: r.getAttribute("Target"), type: r.getAttribute("Type"), mode: r.getAttribute("TargetMode") };
    await this.loadStyles();
    await this.loadNumbering();
    say("Đang chuyển công thức MathType…");
    this.stats = opts.keepMathType ? { found: 0, converted: 0, failed: [], removedIds: new Set() } : await this.convertMathType();
    if (opts.xmlOnly) { this.stats.loadMs = Math.round(performance.now() - t0); return; }
    say("Đang tải hình ảnh…");
    await this.loadImages();
    await this.loadHeaders();
    this.stats.loadMs = Math.round(performance.now() - t0);
  }

  mainPart() {
    // [Content_Types] / _rels/.rels -> word/document.xml
    return this.zip.file("word/document.xml") ? "word/document.xml" : Object.keys(this.zip.files).find((n) => /document\d*\.xml$/.test(n));
  }
  resolve(target) {
    if (!target) return null;
    if (target.startsWith("/")) return target.slice(1);
    const base = this.part.split("/").slice(0, -1);
    for (const seg of target.split("/")) { if (seg === "..") base.pop(); else if (seg !== ".") base.push(seg); }
    return base.join("/");
  }

  async loadStyles() {
    this.styles = {}; this.defaultPStyle = null;
    this.docDefaults = { r: {}, p: {} };
    this.themeFonts = { minor: "Times New Roman", major: "Times New Roman" };
    const th = this.zip.file("word/theme/theme1.xml");
    if (th) {
      const t = await th.async("string");
      const mi = /<a:minorFont>\s*<a:latin typeface="([^"]*)"/.exec(t), ma = /<a:majorFont>\s*<a:latin typeface="([^"]*)"/.exec(t);
      if (mi) this.themeFonts.minor = mi[1];
      if (ma) this.themeFonts.major = ma[1];
    }
    const sf = this.zip.file("word/styles.xml");
    if (!sf) return;
    const sd = parseXml(await sf.async("string"));
    const dd = wkid(sd.documentElement, "docDefaults");
    if (dd) {
      readRpr(wkid(wkid(dd, "rPrDefault"), "rPr"), this.docDefaults.r);
      readPpr(wkid(wkid(dd, "pPrDefault"), "pPr"), this.docDefaults.p);
    }
    for (const s of wkids(sd.documentElement, "style")) {
      const id = wattr(s, "styleId"), type = wattr(s, "type");
      const based = wkid(s, "basedOn");
      this.styles[id] = { type, based: based ? wattr(based, "val") : null, ppr: wkid(s, "pPr"), rpr: wkid(s, "rPr"),
        name: wkid(s, "name") ? wattr(wkid(s, "name"), "val") : id };
      if (type === "paragraph" && (wattr(s, "default") === "1" || wattr(s, "default") === "true")) this.defaultPStyle = id;
    }
    this.styleCache = {};
  }
  styleProps(id) {
    if (!id || !this.styles[id]) return { p: {}, r: {} };
    if (this.styleCache[id]) return this.styleCache[id];
    const chain = [];
    let cur = id, g = 0;
    while (cur && this.styles[cur] && g++ < 20) { chain.unshift(this.styles[cur]); cur = this.styles[cur].based; }
    const p = {}, r = {};
    for (const s of chain) { readPpr(s.ppr, p); readRpr(s.rpr, r); }
    return (this.styleCache[id] = { p, r });
  }

  async loadNumbering() {
    this.abs = {}; this.nums = {};
    const nf = this.zip.file("word/numbering.xml");
    if (!nf) return;
    const nd = parseXml(await nf.async("string"));
    for (const a of wkids(nd.documentElement, "abstractNum")) {
      const lv = {};
      for (const l of wkids(a, "lvl")) {
        const g = (n) => { const k = wkid(l, n); return k ? wattr(k, "val") : null; };
        lv[+wattr(l, "ilvl")] = { start: +(g("start") ?? 1), fmt: g("numFmt") || "decimal", text: g("lvlText") ?? "", suff: g("suff") || "tab",
          ppr: readPpr(wkid(l, "pPr")), rpr: readRpr(wkid(l, "rPr")) };
      }
      this.abs[wattr(a, "abstractNumId")] = lv;
    }
    for (const n of wkids(nd.documentElement, "num")) {
      const ov = {};
      for (const o of wkids(n, "lvlOverride")) { const so = wkid(o, "startOverride"); if (so) ov[+wattr(o, "ilvl")] = +wattr(so, "val"); }
      this.nums[wattr(n, "numId")] = { abs: wattr(wkid(n, "abstractNumId"), "val"), ov };
    }
  }

  async convertMathType() {
    const objs = Array.from(this.doc.getElementsByTagNameNS(NS_W, "object"));
    const st = { found: 0, converted: 0, failed: [], removedIds: new Set() };
    const jobs = [];
    for (const obj of objs) {
      const ole = kids(obj).find((k) => k.localName === "OLEObject");
      const pid = ole ? ole.getAttribute("ProgID") || "" : "";
      if (!EQ_PROGIDS.some((p) => pid.startsWith(p))) continue;
      st.found++;
      const rid = ole.getAttributeNS(NS_R, "id");
      const rel = this.relMap[rid];
      const path = rel && this.resolve(rel.target);
      const f = path && this.zip.file(path);
      if (!f) { st.failed.push([rid, "không thấy file nhúng"]); continue; }
      jobs.push(f.async("uint8array").then((bin) => ({ obj, ole, rid, bin })));
    }
    const done = await Promise.all(jobs);
    for (const { obj, ole, rid, bin } of done) {
      try {
        const run = obj.parentNode;
        const rpr = wkid(run, "rPr");
        let rx = "";
        if (rpr) for (const tag of ["color", "sz", "szCs"]) { const e = wkid(rpr, tag); if (e) rx += `<w:${tag} w:val="${esc(wattr(e, "val"))}"/>`; }
        const eq = mtefParse(oleToMtef(bin));
        const om = parseFrag(this.doc, mtefToOmml(eq, rx).xml);
        const others = kids(run).filter((k) => !(k.namespaceURI === NS_W && (k.localName === "rPr" || k.localName === "object")));
        if (!others.length) run.parentNode.replaceChild(om, run);
        else { run.parentNode.insertBefore(om, run.nextSibling); run.removeChild(obj); }
        st.converted++;
        st.removedIds.add(rid);
        const img = obj.getElementsByTagNameNS(NS_V, "imagedata")[0];
        if (img && img.getAttributeNS(NS_R, "id")) st.removedIds.add(img.getAttributeNS(NS_R, "id"));
      } catch (e) { st.failed.push([rid, e.message]); }
    }
    return st;
  }

  async loadImages() {
    this.imgUrl = {};
    const ids = new Set();
    for (const b of this.doc.getElementsByTagNameNS(NS_A, "blip")) { const id = b.getAttributeNS(NS_R, "embed"); if (id) ids.add(id); }
    for (const v of this.doc.getElementsByTagNameNS(NS_V, "imagedata")) { const id = v.getAttributeNS(NS_R, "id"); if (id) ids.add(id); }
    await Promise.all([...ids].map(async (id) => {
      const rel = this.relMap[id];
      const path = rel && this.resolve(rel.target);
      const f = path && this.zip.file(path);
      if (!f) return;
      const ext = path.split(".").pop().toLowerCase();
      const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp", tif: "image/tiff", tiff: "image/tiff" }[ext];
      let blob;
      if (ext === "wmf" || ext === "emf") { // hình vẽ WMF/EMF -> SVG
        try { const r = metafileToSvg(await f.async("uint8array"), ext); blob = new Blob([r.svg], { type: "image/svg+xml" }); }
        catch (e) { console.warn("không vẽ được", path, e); return; }
      } else if (!mime) return;
      else blob = new Blob([await f.async("uint8array")], { type: mime });
      const url = URL.createObjectURL(blob);
      this.urls.push(url);
      this.imgUrl[id] = url;
    }));
  }

  // ------------------------------------------------------------- dựng HTML
  keep(node) { this.nodes.push(node); return this.nodes.length - 1; }

  render() {
    this.nodes = []; this.eqs.clear(); this.counters = {};
    const body = wkid(this.doc.documentElement, "body");
    this.body = body;
    const sect = wkid(body, "sectPr");
    this.page = { w: 794, h: 1123, mt: 96, mb: 96, ml: 96, mr: 96, hd: 47, fd: 47 };
    if (sect) {
      const sz = wkid(sect, "pgSz"), mg = wkid(sect, "pgMar");
      if (sz) { this.page.w = twPx(wattr(sz, "w")) || 794; this.page.h = twPx(wattr(sz, "h")) || 1123; }
      if (mg) {
        this.page.mt = Math.abs(twPx(wattr(mg, "top"))); this.page.mb = Math.abs(twPx(wattr(mg, "bottom"))); this.page.ml = twPx(wattr(mg, "left")); this.page.mr = twPx(wattr(mg, "right"));
        this.page.hd = twPx(wattr(mg, "header") ?? 708); this.page.fd = twPx(wattr(mg, "footer") ?? 708);
      }
    }
    return this.blocks(body);
  }

  blocks(container) {
    let h = "";
    for (const n of kids(container)) {
      if (n.namespaceURI !== NS_W) {
        if (n.namespaceURI === NS_M && n.localName === "oMathPara") h += `<p data-id="${this.keep(n)}" data-raw="1">${this.eqHtml(n)}</p>`;
        continue;
      }
      if (n.localName === "p") h += this.para(n);
      else if (n.localName === "tbl") h += this.table(n);
      else if (n.localName === "sectPr") continue;
      else if (n.localName === "sdt") h += `<div class="keep" contenteditable="false" data-id="${this.keep(n)}" data-keep="1">${this.blocks(wkid(n, "sdtContent"))}</div>`;
      else if (["bookmarkStart", "bookmarkEnd", "proofErr", "permStart", "permEnd"].includes(n.localName)) continue;
      else h += `<div class="keep" hidden data-id="${this.keep(n)}" data-keep="1"></div>`;
    }
    return h;
  }

  paraProps(p) {
    const ppr = wkid(p, "pPr");
    const direct = readPpr(ppr);
    const sid = direct.pStyle || this.defaultPStyle;
    const sp = this.styleProps(sid);
    const P = Object.assign({}, this.docDefaults.p, sp.p);
    let lvl = null;
    const numId = direct.numId ?? sp.p.numId, ilvl = direct.ilvl ?? sp.p.ilvl ?? 0;
    if (numId && numId !== "0" && this.nums[numId]) {
      lvl = (this.abs[this.nums[numId].abs] || {})[ilvl];
      if (lvl) Object.assign(P, lvl.ppr);
    }
    Object.assign(P, direct);
    if (direct.tabs && sp.p.tabs) { // tab kế thừa từ kiểu + tab riêng
      const merged = sp.p.tabs.slice();
      for (const t of direct.tabs) { const i = merged.findIndex((x) => Math.abs(x.pos - t.pos) < 0.5); if (i >= 0) merged[i] = t; else merged.push(t); }
      P.tabs = merged.sort((a, b) => a.pos - b.pos);
    }
    const R = Object.assign({}, this.docDefaults.r, sp.r);
    const markR = readRpr(wkid(ppr, "rPr"));
    return { P, R, sid, numId, ilvl, lvl, markR };
  }

  fontName(r) {
    if (r.font) return r.font;
    if (r.fontTheme) return /major/.test(r.fontTheme) ? this.themeFonts.major : this.themeFonts.minor;
    return this.themeFonts.minor;
  }
  runCss(r, base) {
    const s = [];
    const d = (k) => r[k] !== base[k];
    if (d("b")) s.push(`font-weight:${r.b ? 700 : 400}`);
    if (d("i")) s.push(`font-style:${r.i ? "italic" : "normal"}`);
    const deco = [r.u && !base.u ? "underline" : "", r.s && !base.s ? "line-through" : ""].filter(Boolean);
    if (deco.length) s.push(`text-decoration:${deco.join(" ")}`);
    if (d("color")) s.push(`color:${r.color || "inherit"}`);
    if (d("sz") && r.sz) s.push(`font-size:${r.sz}pt`);
    if (this.fontName(r) !== this.fontName(base)) s.push(`font-family:${cssFont(this.fontName(r))}`);
    if (r.hl) s.push(`background:${HL[r.hl] || r.hl}`);
    if (r.caps) s.push("text-transform:uppercase");
    if (r.sc) s.push("font-variant:small-caps");
    if (r.va) s.push(`vertical-align:${r.va === "sup" ? "super" : "sub"};font-size:${((r.sz || base.sz || 12) * 0.66).toFixed(1)}pt`);
    return s.join(";");
  }

  numLabel(numId, ilvl, lvl) {
    const n = this.nums[numId];
    const key = Object.keys(n.ov).length ? "n" + numId : "a" + n.abs;
    const c = (this.counters[key] = this.counters[key] || []);
    const levels = this.abs[n.abs] || {};
    for (let k = 0; k <= ilvl; k++) if (c[k] === undefined) c[k] = (n.ov[k] ?? (levels[k] ? levels[k].start : 1)) - 1;
    c[ilvl]++;
    c.length = ilvl + 1;
    if (lvl.fmt === "bullet") return BULLET[lvl.text] || lvl.text || "•";
    if (lvl.fmt === "none") return "";
    return lvl.text.replace(/%(\d)/g, (_, d) => { const L = levels[+d - 1] || lvl; return fmtNum(c[+d - 1] ?? 1, L.fmt); });
  }

  para(p) {
    const { P, R, numId, ilvl, lvl, markR } = this.paraProps(p);
    this.curP = P; this.curR = R;
    const css = [];
    if (P.jc && P.jc !== "left") css.push(`text-align:${P.jc}`);
    if (P.indL) css.push(`margin-left:${P.indL.toFixed(1)}px`);
    if (P.indR) css.push(`margin-right:${P.indR.toFixed(1)}px`);
    if (P.hang) css.push(`text-indent:${(-P.hang).toFixed(1)}px`);
    else if (P.first) css.push(`text-indent:${P.first.toFixed(1)}px`);
    if (P.before) css.push(`margin-top:${P.before.toFixed(1)}px`);
    if (P.after) css.push(`margin-bottom:${P.after.toFixed(1)}px`);
    if (P.line) css.push(P.lineRule === "auto" ? `line-height:${(P.line / 240 * 1.15).toFixed(3)}` : `line-height:${twPx(P.line).toFixed(1)}px`);
    if (P.bg) css.push(`background:${P.bg}`);
    for (const side of ["top", "bottom", "left", "right"]) {
      const b = P["bd_" + side];
      if (b) css.push(`border-${side}:${b.st === "double" ? Math.max(3, b.w * 3) : b.w}px ${b.st} ${b.c}`, `padding-${side}:${b.sp.toFixed(1)}px`);
    }
    css.push(`font-size:${R.sz || 11}pt`, `font-family:${cssFont(this.fontName(R))}`);
    if (R.b) css.push("font-weight:700");
    if (R.i) css.push("font-style:italic");
    if (R.color) css.push(`color:${R.color}`);
    let inner = "";
    if (lvl) {
      const lab = this.numLabel(numId, ilvl, lvl);
      p.__numLabel = lab;
      const lr = Object.assign({}, R, lvl.rpr);
      inner += `<span class="num" contenteditable="false" style="${this.runCss(lr, R)}">${esc(lab)}</span>` +
        (lvl.suff === "tab" ? '<span class="tab num-tab" contenteditable="false">\t</span>' : lvl.suff === "space" ? '<span class="num" contenteditable="false"> </span>' : "");
    }
    inner += this.inlines(p, R);
    const body = inner.replace(/<span class="num[^>]*>[^<]*<\/span>/g, "");
    if (!body.replace(/<[^>]*>/g, "").length && !/<(img|math|br)|class="(tab|obj|eq)/.test(body)) inner += "<br>";
    const tabs = P.tabs && P.tabs.length ? ` data-tabs="${P.tabs.filter((t) => t.val !== "clear" && t.val !== "bar").map((t) => `${t.pos.toFixed(1)}:${t.val[0]}`).join(",")}"` : "";
    const hang = P.hang ? ` data-hang="${P.indL || 0}"` : "";
    return `<p data-id="${this.keep(p)}" style="${css.join(";")}"${tabs}${hang}${P.pbb ? ' class="pbb"' : ""}>${inner}</p>`;
  }

  inlines(parent, R, inHl) {
    let h = "";
    let fld = 0, instr = "", special = false; // trường: 0 ngoài, 1 phần mã, 2 phần kết quả
    for (const n of kids(parent)) {
      const ns = n.namespaceURI, ln = n.localName;
      if (ns === NS_M && (ln === "oMath" || ln === "oMathPara")) { h += this.eqHtml(n); continue; }
      if (ns !== NS_W) continue;
      if (ln === "r") {
        const fc = wkid(n, "fldChar");
        if (fc) {
          const t = wattr(fc, "fldCharType");
          if (t === "begin") { fld = 1; instr = ""; }
          else if (t === "separate") {
            fld = 2;
            const m = /\b(NUMPAGES|SECTIONPAGES|PAGE)\b/.exec(instr);
            if (m) { special = true; h += `<span class="fld" data-f="${m[1] === "PAGE" ? "PAGE" : "NUMPAGES"}">1</span>`; }
          } else if (t === "end") { fld = 0; special = false; }
        }
        const it = wkid(n, "instrText");
        if (it) { instr += it.textContent; continue; }
        if (fld === 1 || special) continue;
        h += this.run(n, R);
      } else if (ln === "fldSimple") {
        const m = /\b(NUMPAGES|SECTIONPAGES|PAGE)\b/.exec(wattr(n, "instr") || "");
        h += m ? `<span class="fld" data-f="${m[1] === "PAGE" ? "PAGE" : "NUMPAGES"}">1</span>` : this.inlines(n, R);
      } else if (ln === "hyperlink") {
        h += `<span class="link" data-hl="${this.keep(n)}">${this.inlines(n, R)}</span>`;
      } else if (["ins", "smartTag", "customXml", "dir", "bdo"].includes(ln)) {
        h += this.inlines(n, R);
      } else if (ln === "sdt") {
        h += this.inlines(wkid(n, "sdtContent"), R);
      }
    }
    return h;
  }

  // ------------------------------------------------------------- đầu trang / chân trang
  async loadHeaders() {
    this.hf = { header: {}, footer: {} };
    this.watermark = null;
    const sect = wkid(wkid(this.doc.documentElement, "body"), "sectPr");
    this.titlePg = !!(sect && wkid(sect, "titlePg") && wOn(wkid(sect, "titlePg")));
    if (!sect) return;
    for (const kind of ["header", "footer"]) {
      for (const ref of wkids(sect, kind + "Reference")) {
        const type = wattr(ref, "type") || "default";
        const rel = this.relMap[ref.getAttributeNS(NS_R, "id")];
        const path = rel && this.resolve(rel.target);
        const f = path && this.zip.file(path);
        if (!f) continue;
        const xdoc = parseXml(await f.async("string"));
        const imgMap = {};
        const rp = path.replace(/([^/]+)$/, "_rels/$1.rels");
        if (this.zip.file(rp)) {
          const rd = parseXml(await this.zip.file(rp).async("string"));
          for (const r of kids(rd.documentElement)) {
            if (!/\/image$/.test(r.getAttribute("Type") || "")) continue;
            const ip = this.resolve(r.getAttribute("Target"));
            const fi = this.zip.file(ip);
            if (!fi) continue;
            const ext = ip.split(".").pop().toLowerCase();
            let blob;
            try {
              if (ext === "wmf" || ext === "emf") blob = new Blob([metafileToSvg(await fi.async("uint8array"), ext).svg], { type: "image/svg+xml" });
              else blob = new Blob([await fi.async("uint8array")], { type: { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif" }[ext] || "application/octet-stream" });
            } catch (e) { continue; }
            const url = URL.createObjectURL(blob); this.urls.push(url); imgMap[r.getAttribute("Id")] = url;
          }
        }
        // hình mờ (watermark) nằm trong đầu trang: tách ra để vẽ riêng giữa trang, không in như chữ đầu trang
        if (kind === "header") {
          for (const sh of Array.from(xdoc.getElementsByTagNameNS(NS_V, "shape"))) {
            const id = (sh.getAttribute("id") || "") + " " + (sh.getAttributeNS(NS_O, "spid") || "");
            const tp = sh.getElementsByTagNameNS(NS_V, "textpath")[0];
            const im = sh.getElementsByTagNameNS(NS_V, "imagedata")[0];
            if (!/WaterMark|Watermark/i.test(id) && !(tp && /position:absolute/.test(sh.getAttribute("style") || ""))) continue;
            const st = sh.getAttribute("style") || "";
            const wm = { rot: +((/rotation:(-?[\d.]+)/.exec(st) || [])[1] || 0) };
            if (tp) {
              const fill = sh.getElementsByTagNameNS(NS_V, "fill")[0];
              Object.assign(wm, { type: "text", text: tp.getAttribute("string") || "", color: sh.getAttribute("fillcolor") || "silver",
                opacity: fill && fill.getAttribute("opacity") ? parseFloat(fill.getAttribute("opacity").replace(/f$/, "")) / (/f$/.test(fill.getAttribute("opacity")) ? 65536 : 1) : 1,
                font: ((/font-family:"?([^";]+)/.exec(tp.getAttribute("style") || "") || [])[1] || "Times New Roman").replace(/&quot;/g, "") });
            } else if (im) {
              const rid = im.getAttributeNS(NS_R, "id");
              const mw = /width:([\d.]+)pt/.exec(st), mh = /height:([\d.]+)pt/.exec(st);
              Object.assign(wm, { type: "image", url: imgMap[rid], w: mw ? +mw[1] : 0, h: mh ? +mh[1] : 0, washout: !!im.getAttribute("gain") });
            } else continue;
            if (!this.watermark || type === "default") this.watermark = wm;
            let run = sh; while (run && !(run.namespaceURI === NS_W && run.localName === "r")) run = run.parentNode;
            if (run && run.parentNode) run.parentNode.removeChild(run);
          }
        }
        this.hf[kind][type] = { path, xdoc, imgMap, html: null };
      }
    }
  }
  hfHtml(kind, pageNo, total) {
    const set = this.hf && this.hf[kind];
    if (!set) return "";
    const e = (pageNo === 1 && this.titlePg ? set.first : null) || set.default || (pageNo === 1 ? null : null);
    if (!e) return "";
    if (e.html === null) {
      const saveImg = this.imgUrl, saveCnt = this.counters, saveNodes = this.nodes.length;
      this.imgUrl = e.imgMap; this.counters = {};
      e.html = hfTabs(this.blocks(e.xdoc.documentElement));
      this.imgUrl = saveImg; this.counters = saveCnt; this.nodes.length = saveNodes;
    }
    return e.html.replace(/<span class="fld" data-f="(PAGE|NUMPAGES)">1<\/span>/g, (_, f) => (f === "PAGE" ? pageNo : total)).replace(/ contenteditable="false"/g, "").replace(/ data-(eq|id|r|k)="\d+"/g, "");
  }
  hfPlain(kind) {
    const e = this.hf && this.hf[kind] && this.hf[kind].default;
    if (!e) return { text: "", page: false, align: "center" };
    let text = "", page = false, total = false, align = "center";
    for (const p of Array.from(e.xdoc.getElementsByTagNameNS(NS_W, "p"))) {
      const jc = wkid(wkid(p, "pPr"), "jc");
      let s = "", fldState = 0, instr = "";
      for (const r of Array.from(p.getElementsByTagNameNS(NS_W, "r"))) {
        const fc = wkid(r, "fldChar"); if (fc) { const t = wattr(fc, "fldCharType"); fldState = t === "begin" ? 1 : t === "separate" ? 2 : 0; if (t === "separate") { if (/\bPAGE\b/.test(instr)) page = true; if (/NUMPAGES/.test(instr)) total = true; } if (t === "begin") instr = ""; continue; }
        const it = wkid(r, "instrText"); if (it) { instr += it.textContent; continue; }
        if (fldState) continue;
        for (const t of wkids(r, "t")) s += t.textContent;
      }
      for (const fs of Array.from(p.getElementsByTagNameNS(NS_W, "fldSimple"))) { const ins = wattr(fs, "instr") || ""; if (/\bPAGE\b/.test(ins)) page = true; if (/NUMPAGES/.test(ins)) total = true; }
      s = s.replace(/Trang\s*\/?\s*$/i, "").trim();
      if (s) { text += (text ? " " : "") + s; if (jc) align = { both: "left", start: "left", end: "right" }[wattr(jc, "val")] || wattr(jc, "val"); }
    }
    return { text, page, total, align };
  }
  // khổ giấy và lề (cm)
  setPageSetup(o) {
    const sect = wkid(this.body, "sectPr") || (() => { const s = this.W("sectPr"); this.body.appendChild(s); return s; })();
    const SECT_ORDER = ["headerReference", "footerReference", "footnotePr", "endnotePr", "type", "pgSz", "pgMar", "paperSrc", "pgBorders", "lnNumType", "pgNumType", "cols", "formProt", "vAlign", "noEndnote", "titlePg", "textDirection", "bidi", "rtlGutter", "docGrid", "printerSettings", "sectPrChange"];
    const SIZES = { A4: [11906, 16838], Letter: [12240, 15840], A5: [8391, 11906] };
    const sz = wkid(sect, "pgSz");
    let w = +(sz && wattr(sz, "w")) || 11906, h = +(sz && wattr(sz, "h")) || 16838;
    const wasLand = w > h;
    if (SIZES[o.size]) [w, h] = SIZES[o.size];
    const land = o.orient ? o.orient === "landscape" : wasLand;
    if (land !== w > h) [w, h] = [h, w];
    setChild(sect, "pgSz", land ? { w, h, orient: "landscape" } : { w, h }, SECT_ORDER);
    if (o.t === undefined) return;
    const old = wkid(sect, "pgMar");
    const cm = (v) => Math.round(v * 567);
    setChild(sect, "pgMar", { top: cm(o.t), right: cm(o.r), bottom: cm(o.b), left: cm(o.l),
      header: old ? wattr(old, "header") || 567 : 567, footer: old ? wattr(old, "footer") || 567 : 567, gutter: 0 }, SECT_ORDER);
  }

  // ảnh mới chèn: ghi vào gói ngay, trả về mã quan hệ
  addImage(buf, ext, url) {
    const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
    const base = this.part.split("/").slice(0, -1).join("/");
    let n = (this.newImgSeq || 0) + 1, rid;
    while (this.relMap["rIdNI" + n]) n++;
    this.newImgSeq = n; rid = "rIdNI" + n;
    const name = `media/imageNI${n}_${Date.now() % 100000}.${ext}`;
    this.zip.file(`${base}/${name}`, buf);
    const r = this.rels.createElementNS(NS_PR, "Relationship");
    r.setAttribute("Id", rid); r.setAttribute("Type", REL); r.setAttribute("Target", name);
    this.rels.documentElement.appendChild(r);
    this.relMap[rid] = { target: name, type: REL };
    (this.newImgExt = this.newImgExt || new Set()).add(ext);
    if (url) this.imgUrl[rid] = url;
    return rid;
  }
  imgRun(el) {
    const emu = (px) => Math.round(px * 9525);
    const img = el.querySelector("img");
    const cx = emu(parseFloat(img.style.width) || img.width || 100), cy = emu(parseFloat(img.style.height) || img.height || 100);
    const id = 7000 + (+el.dataset.newimg.replace(/\D/g, "") || 1);
    const descr = el.dataset.fig ? ` descr="${xesc("MathDoc-Hinh:" + el.dataset.fig).replace(/"/g, "&quot;")}"` : "";
    const svgExt = el.dataset.svgrid ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${el.dataset.svgrid}"/></a:ext></a:extLst>` : "";
    const x = `<w:r xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:drawing>` +
      `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Hình ${id}"${descr}/>` +
      `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Hình ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${el.dataset.newimg}">${svgExt}</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    return this.doc.importNode(parseXml(x).documentElement, true);
  }

  // bảng mới (chèn hoặc dán): dựng w:tbl từ HTML
  buildTable(el) {
    const d = this.doc;
    const tbl = this.W("tbl");
    const tpr = mkW(d, "tblPr");
    tbl.appendChild(tpr);
    tpr.appendChild(mkW(d, "tblW", { w: 0, type: "auto" }));
    tpr.appendChild(mkW(d, "tblLayout", { type: "fixed" }));
    const rows = Array.from(el.rows).filter((r) => !r.classList.contains("pgsp") && r.closest("table") === el);
    const ncol = Math.max(1, ...rows.map((tr) => Array.from(tr.cells).reduce((a, c) => a + (c.colSpan || 1), 0)));
    const cols = Array.from(el.querySelectorAll(":scope > colgroup > col")).map((c) => parseFloat(c.style.width));
    const total = el.getBoundingClientRect().width / ((el.closest(".doc") || el).getBoundingClientRect().width / ((el.closest(".doc") || el).offsetWidth || 1) || 1);
    const colTw = Array.from({ length: ncol }, (_, i) => Math.round((cols[i] || total / ncol || 100) * 15));
    const grid = mkW(d, "tblGrid");
    for (const w of colTw) grid.appendChild(mkW(d, "gridCol", { w }));
    tbl.appendChild(grid);
    for (const tr of rows) {
      const wtr = this.W("tr");
      let ci = 0;
      for (const td of Array.from(tr.cells)) {
        const span = td.colSpan || 1;
        const tc = this.W("tc");
        const tcp = mkW(d, "tcPr");
        tcp.appendChild(mkW(d, "tcW", { w: colTw.slice(ci, ci + span).reduce((a, b) => a + b, 0), type: "dxa" }));
        if (span > 1) tcp.appendChild(mkW(d, "gridSpan", { val: span }));
        tc.appendChild(tcp);
        ci += span;
        const blocks = td.hidden ? [] : this.saveBlocks(td);
        if (!td.children.length && td.textContent.trim()) { const p = this.W("p"); this.walkInline(td, { p, target: p, lastKey: null, lastRun: null }, null, getComputedStyle(td)); blocks.push(p); }
        if (!blocks.length || blocks[blocks.length - 1].localName !== "p") blocks.push(this.W("p"));
        for (const b of blocks) tc.appendChild(b);
        wtr.appendChild(tc);
      }
      tbl.appendChild(wtr);
    }
    applyTableBorders(tbl, el.dataset.borders || (el.classList.contains("bd") ? "all" : "none"));
    applyTableSizes(tbl, el);
    return tbl;
  }

  // đọc đầu/chân trang hiện có thành 3 ô Trái / Giữa / Phải ({trang}, {tong} là số trang)
  hfSlots(kind, type = "default") {
    const out = { left: "", center: "", right: "" };
    const e = this.hf && this.hf[kind] && this.hf[kind][type];
    if (!e) return out;
    const paras = Array.from(e.xdoc.getElementsByTagNameNS(NS_W, "p"));
    for (const p of paras) {
      const segs = [""];
      let fld = 0, instr = "";
      const walk = (node) => {
        for (const k of kids(node)) {
          if (k.namespaceURI !== NS_W) continue;
          if (k.localName === "r") {
            for (const c of kids(k)) {
              if (c.localName === "fldChar") { const t = wattr(c, "fldCharType"); if (t === "begin") { fld = 1; instr = ""; } else if (t === "separate") { fld = 2; if (/NUMPAGES|SECTIONPAGES/.test(instr)) segs[segs.length - 1] += "{tong}"; else if (/\bPAGE\b/.test(instr)) segs[segs.length - 1] += "{trang}"; } else fld = 0; }
              else if (c.localName === "instrText") instr += c.textContent;
              else if (fld) continue;
              else if (c.localName === "t") segs[segs.length - 1] += c.textContent;
              else if (c.localName === "tab") segs.push("");
            }
          } else if (k.localName === "fldSimple") { const ins = wattr(k, "instr") || ""; segs[segs.length - 1] += /NUMPAGES/.test(ins) ? "{tong}" : /\bPAGE\b/.test(ins) ? "{trang}" : ""; }
          else if (["hyperlink", "ins", "smartTag", "sdt", "sdtContent", "customXml"].includes(k.localName)) walk(k);
        }
      };
      walk(p);
      if (!segs.join("").trim()) continue;
      const jc = wattr(wkid(wkid(p, "pPr"), "jc"), "val");
      let slots;
      if (segs.length === 1) slots = { [jc === "center" ? "center" : jc === "right" || jc === "end" ? "right" : "left"]: segs[0] };
      else if (segs.length === 2) slots = { left: segs[0], right: segs[1] };
      else slots = { left: segs[0], center: segs[1], right: segs.slice(2).join(" ") };
      for (const k of ["left", "center", "right"]) if (slots[k] && slots[k].trim()) out[k] = (out[k] ? out[k] + " " : "") + slots[k].trim();
    }
    return out;
  }

  // đặt đầu trang / chân trang / hình mờ mới (thay cho cái cũ)
  // o = { header:{left,center,right}, footer:{…}, size, bold, italic, headerLine, footerLine, firstDiff,
  //       watermark: null | {type:"text", text, color, opacity, diagonal} | {type:"image", bytes, ext, scale, washout} }
  async setHeaderFooter(o) {
    const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
    const NS_W10 = "urn:schemas-microsoft-com:office:word";
    const x = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const P = this.page, W = Math.round((P.w - P.ml - P.mr) * 15); // bề rộng vùng chữ (twip)
    const rpr = `<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${o.bold ? "<w:b/><w:bCs/>" : ""}${o.italic ? "<w:i/><w:iCs/>" : ""}<w:sz w:val="${o.size * 2}"/><w:szCs w:val="${o.size * 2}"/></w:rPr>`;
    const run = (t) => (t ? `<w:r>${rpr}<w:t xml:space="preserve">${x(t)}</w:t></w:r>` : "");
    const field = (name) => `<w:r>${rpr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rpr}<w:instrText xml:space="preserve"> ${name} </w:instrText></w:r><w:r>${rpr}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${rpr}<w:t>1</w:t></w:r><w:r>${rpr}<w:fldChar w:fldCharType="end"/></w:r>`;
    const rich = (t) => String(t || "").split(/(\{trang\}|\{tong\}|\{tổng\})/i).map((part) => (/^\{trang\}$/i.test(part) ? field("PAGE") : /^\{t(o|ổ)ng\}$/i.test(part) ? field("NUMPAGES") : run(part))).join("");
    const tabR = `<w:r>${rpr}<w:tab/></w:r>`;
    const para = (sl, line, extra = "") => {
      const has = (k) => sl && String(sl[k] || "").trim();
      const bdr = line ? `<w:pBdr><w:${line} w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr>` : "";
      let jc = "left", body;
      if (!has("left") && !has("right")) { jc = "center"; body = rich(sl && sl.center); }
      else if (!has("center") && !has("right")) body = rich(sl.left);
      else body = rich(sl.left) + tabR + rich(sl.center) + tabR + rich(sl.right);
      const tabs = `<w:tabs><w:tab w:val="center" w:pos="${Math.round(W / 2)}"/><w:tab w:val="right" w:pos="${W}"/></w:tabs>`;
      return `<w:p><w:pPr>${bdr}${tabs}<w:spacing w:before="0" w:after="0"/><w:jc w:val="${jc}"/></w:pPr>${extra}${body}</w:p>`;
    };
    // hình mờ
    const wmv = o.watermark;
    let wmXml = "", wmMedia = null;
    if (wmv && wmv.type === "text" && wmv.text.trim()) {
      const wPt = (P.w - P.ml - P.mr) * 0.75 * (wmv.diagonal ? 1 : 0.9);
      const len = Math.max(3, [...wmv.text].length);
      const hPt = Math.min(wPt / (len * 0.55), wPt / 2.2);
      wmXml = `<w:r><w:rPr><w:noProof/></w:rPr><w:pict><v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/><v:f eqn="mid @5 @6"/><v:f eqn="mid @8 @5"/><v:f eqn="mid @7 @8"/><v:f eqn="mid @6 @7"/><v:f eqn="sum @6 0 @5"/></v:formulas><v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/><v:textpath on="t" fitshape="t"/><v:handles><v:h position="#0,bottomRight" xrange="6629,14971"/></v:handles><o:lock v:ext="edit" text="t" shapetype="t"/></v:shapetype>` +
        `<v:shape id="PowerPlusWaterMarkObject1" o:spid="_x0000_s2049" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:${wPt.toFixed(1)}pt;height:${hPt.toFixed(1)}pt;${wmv.diagonal ? "rotation:315;" : ""}z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f" fillcolor="${x(wmv.color)}" stroked="f"><v:fill opacity="${(+wmv.opacity).toFixed(2)}"/><v:textpath style="font-family:&quot;Times New Roman&quot;;font-size:1pt;font-weight:bold" string="${x(wmv.text.trim())}"/><w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict></w:r>`;
    } else if (wmv && wmv.type === "image" && wmv.bytes) {
      const maxW = (P.w - P.ml - P.mr) * 0.75, maxH = (P.h - P.mt - P.mb) * 0.75;
      let w = wmv.pxW * 0.75 * (wmv.scale || 1), h = wmv.pxH * 0.75 * (wmv.scale || 1);
      if (!wmv.scale || w > maxW || h > maxH) { const k = Math.min(maxW * 0.8 / wmv.pxW / 0.75, maxH * 0.8 / wmv.pxH / 0.75); w = wmv.pxW * 0.75 * k; h = wmv.pxH * 0.75 * k; }
      wmMedia = { name: `media/watermarkMD.${wmv.ext}`, bytes: wmv.bytes, ext: wmv.ext };
      wmXml = `<w:r><w:rPr><w:noProof/></w:rPr><w:pict>${MT_SHAPETYPE}<v:shape id="WordPictureWatermark1" o:spid="_x0000_s2050" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:${w.toFixed(1)}pt;height:${h.toFixed(1)}pt;z-index:-251656192;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f"><v:imagedata r:id="rIdWm1" o:title=""${wmv.washout ? ' gain="19661f" blacklevel="22938f"' : ""}/><w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict></w:r>`;
    }
    const root = (tag, body) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:${tag} xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:v="${NS_V}" xmlns:o="${NS_O}" xmlns:w10="${NS_W10}">${body}</w:${tag}>`;
    const parts = [
      { kind: "header", type: "default", name: "headerMD1.xml", id: "rIdMDh", xml: root("hdr", para(o.header, o.headerLine ? "bottom" : "", wmXml)), wm: !!wmMedia },
      { kind: "footer", type: "default", name: "footerMD1.xml", id: "rIdMDf", xml: root("ftr", para(o.footer, o.footerLine ? "top" : "")) },
    ];
    if (o.firstDiff) { // trang đầu (bìa): không đầu/chân trang, vẫn giữ hình mờ
      parts.push({ kind: "header", type: "first", name: "headerMD2.xml", id: "rIdMDh2", xml: root("hdr", para(null, "", wmXml)), wm: !!wmMedia });
      parts.push({ kind: "footer", type: "first", name: "footerMD2.xml", id: "rIdMDf2", xml: root("ftr", para(null, "")) });
    }
    const base = this.part.split("/").slice(0, -1).join("/");
    let ct = await this.zip.file("[Content_Types].xml").async("string");
    const sect = wkid(this.body, "sectPr") || (() => { const s = this.W("sectPr"); this.body.appendChild(s); return s; })();
    for (const r of kids(sect)) if (r.localName === "headerReference" || r.localName === "footerReference" || r.localName === "titlePg") sect.removeChild(r);
    // bỏ phần đầu/chân trang do lần trước tạo mà lần này không dùng
    for (const old of ["headerMD1.xml", "headerMD2.xml", "footerMD1.xml", "footerMD2.xml"]) {
      if (parts.some((p) => p.name === old)) continue;
      this.zip.remove(`${base}/${old}`); this.zip.remove(`${base}/_rels/${old}.rels`);
      ct = ct.replace(new RegExp(`<Override PartName="/${base}/${old}"[^>]*/>`), "");
    }
    for (const id of ["rIdMDh", "rIdMDh2", "rIdMDf", "rIdMDf2"]) {
      if (parts.some((p) => p.id === id)) continue;
      const rel = kids(this.rels.documentElement).find((r) => r.getAttribute("Id") === id);
      if (rel) this.rels.documentElement.removeChild(rel);
      delete this.relMap[id];
    }
    if (wmMedia) {
      this.zip.file(`${base}/${wmMedia.name}`, wmMedia.bytes);
      const ctype = { png: "image/png", jpeg: "image/jpeg", jpg: "image/jpeg", gif: "image/gif" }[wmMedia.ext];
      if (!new RegExp(`Extension="${wmMedia.ext}"`, "i").test(ct)) ct = ct.replace("</Types>", `<Default Extension="${wmMedia.ext}" ContentType="${ctype}"/></Types>`);
    }
    const refs = [];
    for (const p of parts) {
      this.zip.file(`${base}/${p.name}`, p.xml);
      if (p.wm) this.zip.file(`${base}/_rels/${p.name}.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${NS_PR}"><Relationship Id="rIdWm1" Type="${REL}image" Target="${wmMedia.name}"/></Relationships>`);
      else this.zip.remove(`${base}/_rels/${p.name}.rels`);
      if (!ct.includes(`/${base}/${p.name}"`)) ct = ct.replace("</Types>", `<Override PartName="/${base}/${p.name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${p.kind}+xml"/></Types>`);
      let rel = kids(this.rels.documentElement).find((r) => r.getAttribute("Id") === p.id);
      if (!rel) { rel = this.rels.createElementNS(NS_PR, "Relationship"); this.rels.documentElement.appendChild(rel); }
      rel.setAttribute("Id", p.id); rel.setAttribute("Type", REL + p.kind); rel.setAttribute("Target", p.name);
      this.relMap[p.id] = { target: p.name, type: REL + p.kind };
      const ref = this.W(p.kind + "Reference");
      ref.setAttributeNS(NS_W, "w:type", p.type);
      ref.setAttributeNS(NS_R, "r:id", p.id);
      refs.push(ref);
    }
    // thứ tự trong sectPr: headerReference… footerReference… rồi các phần khác; titlePg đặt đúng chỗ
    const hdrs = refs.filter((r) => r.localName === "headerReference"), ftrs = refs.filter((r) => r.localName === "footerReference");
    for (const r of [...hdrs, ...ftrs].reverse()) sect.insertBefore(r, sect.firstChild);
    if (o.firstDiff) {
      const SECT_ORDER = ["headerReference", "footerReference", "footnotePr", "endnotePr", "type", "pgSz", "pgMar", "paperSrc", "pgBorders", "lnNumType", "pgNumType", "cols", "formProt", "vAlign", "noEndnote", "titlePg", "textDirection", "bidi", "rtlGutter", "docGrid", "printerSettings", "sectPrChange"];
      setChild(sect, "titlePg", {}, SECT_ORDER);
    }
    this.zip.file("[Content_Types].xml", ct);
    this.zip.file(this.relsPath, new XMLSerializer().serializeToString(this.rels));
    await this.loadHeaders();
  }

  run(r, pR) {
    const own = readRpr(wkid(r, "rPr"));
    const rs = own.rStyle ? this.styleProps(own.rStyle).r : {};
    const eff = Object.assign({}, pR, rs, own);
    if (eff.hide) return "";
    let h = "";
    let text = "";
    const flush = () => { if (text) { h += esc(text); text = ""; } };
    for (const k of kids(r)) {
      if (k.namespaceURI !== NS_W && !(k.namespaceURI === NS_M)) {
        if (k.localName === "AlternateContent") { flush(); h += this.opaque(r, k); }
        continue;
      }
      switch (k.localName) {
        case "t": text += k.textContent; break;
        case "tab": flush(); h += '<span class="tab" contenteditable="false">\t</span>'; break;
        case "br": {
          flush();
          const type = wattr(k, "type");
          if (type === "page" || type === "column") h += this.opaque(r, k, '<span class="pgbr">— ngắt trang —</span>');
          else h += "<br>";
          break;
        }
        case "cr": flush(); h += "<br>"; break;
        case "noBreakHyphen": text += "‑"; break;
        case "softHyphen": break;
        case "sym": { const c = parseInt(wattr(k, "char"), 16); text += String.fromCharCode(c >= 0xf000 ? c - 0xf000 : c); break; }
        case "drawing": case "pict": case "object": flush(); h += this.opaque(r, k); break;
        case "rPr": case "lastRenderedPageBreak": case "fldChar": case "instrText": break;
        default: break;
      }
    }
    flush();
    const css = this.runCss(eff, pR);
    return `<span data-r="${this.keep(wkid(r, "rPr") || null)}"${css ? ` style="${css}"` : ""}>${h}</span>`;
  }

  opaque(run, child, label) {
    // giữ nguyên run gốc (chỉ chứa phần tử này) để lưu lại y hệt
    const clone = run.cloneNode(false);
    const rpr = wkid(run, "rPr");
    if (rpr) clone.appendChild(rpr.cloneNode(true));
    clone.appendChild(child.cloneNode(true));
    const id = this.keep(clone);
    let inner = label || "";
    if (!label) {
      const blip = child.getElementsByTagNameNS(NS_A, "blip")[0];
      const vimg = child.getElementsByTagNameNS(NS_V, "imagedata")[0];
      const rid = blip ? blip.getAttributeNS(NS_R, "embed") : vimg ? vimg.getAttributeNS(NS_R, "id") : null;
      let w = 0, hgt = 0;
      const ext = child.getElementsByTagNameNS(NS_WP, "extent")[0];
      if (ext) { w = +ext.getAttribute("cx") / 9525; hgt = +ext.getAttribute("cy") / 9525; }
      const shape = child.getElementsByTagNameNS(NS_V, "shape")[0];
      if (!w && shape) {
        const st = shape.getAttribute("style") || "";
        const mw = /width:([\d.]+)(pt|px|in)/.exec(st), mh = /height:([\d.]+)(pt|px|in)/.exec(st);
        const cv = (m) => (m ? +m[1] * ({ pt: 4 / 3, px: 1, in: 96 }[m[2]]) : 0);
        w = cv(mw); hgt = cv(mh);
      }
      const floating = !!child.getElementsByTagNameNS(NS_WP, "anchor")[0];
      if (rid && this.imgUrl[rid]) inner = `<img src="${this.imgUrl[rid]}" style="width:${w ? w.toFixed(0) + "px" : "auto"};height:${hgt ? hgt.toFixed(0) + "px" : "auto"}" alt="">`;
      else inner = `<span class="ph" style="width:${Math.max(w, 40).toFixed(0)}px;height:${Math.max(hgt, 20).toFixed(0)}px">${rid ? "hình (WMF/EMF)" : "đối tượng"}</span>`;
      if (floating) return `<span class="obj float" contenteditable="false" data-k="${id}">${inner}</span>`;
      const dp = child.getElementsByTagNameNS(NS_WP, "docPr")[0], ds = dp ? dp.getAttribute("descr") || "" : "";
      if (ds.startsWith("MathDoc-Hinh:")) return `<span class="obj" contenteditable="false" data-k="${id}" data-fig="${ds.slice(13).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${inner}</span>`;
    }
    return `<span class="obj" contenteditable="false" data-k="${id}">${inner}</span>`;
  }

  eqHtml(n) {
    const id = ++this.eqSeq;
    this.eqs.set(id, { node: n, edited: null });
    const display = n.localName === "oMathPara";
    const oms = display ? kids(n).filter((k) => k.localName === "oMath") : [n];
    const mml = oms.map((o) => `<math displaystyle="true"${display ? ' display="block"' : ""}>${tightenMml(ommlToMathml(o))}</math>`).join("");
    return `<span class="eq${display ? " disp" : ""}" contenteditable="false" data-eq="${id}">${mml}</span>`;
  }

  table(t) {
    const tblId = this.keep(t);
    const allTc = Array.from(t.getElementsByTagNameNS(NS_W, "tc"));
    const grid = wkids(wkid(t, "tblGrid"), "gridCol").map((g) => twPx(wattr(g, "w")));
    const tpr = wkid(t, "tblPr");
    const B = tblBorderSides(tpr);
    const jc = tpr && wkid(tpr, "jc") ? wattr(wkid(tpr, "jc"), "val") : null;
    const tst = [jc === "center" ? "margin-left:auto;margin-right:auto" : "", ...["top", "bottom", "left", "right"].filter((k) => B[k]).map((k) => `border-${k}:1px solid #000`)].filter(Boolean).join(";");
    let h = `<table data-id="${tblId}" class="${[B.insideH ? "bih" : "", B.insideV ? "biv" : ""].join(" ").trim()}"${tst ? ` style="${tst}"` : ""}>`;
    if (grid.length) h += "<colgroup>" + grid.map((w) => `<col style="width:${w.toFixed(0)}px">`).join("") + "</colgroup>";
    const rows = wkids(t, "tr");
    // tính rowspan cho ô gộp dọc
    const layout = rows.map((tr) => {
      let col = 0;
      return wkids(tr, "tc").map((tc) => {
        const pr = wkid(tc, "tcPr");
        const span = pr && wkid(pr, "gridSpan") ? +wattr(wkid(pr, "gridSpan"), "val") : 1;
        const vm = pr && wkid(pr, "vMerge");
        const cell = { tc, col, span, vm: vm ? (wattr(vm, "val") === "restart" ? "restart" : "cont") : null, rs: 1 };
        col += span;
        return cell;
      });
    });
    layout.forEach((cells, ri) => cells.forEach((c) => {
      if (c.vm !== "restart") return;
      for (let rj = ri + 1; rj < layout.length; rj++) {
        const below = layout[rj].find((x) => x.col === c.col);
        if (below && below.vm === "cont") { c.rs++; below.hidden = true; } else break;
      }
    }));
    layout.forEach((cells, ri) => {
      const trh = wkid(wkid(rows[ri], "trPr"), "trHeight");
      const hv = trh ? twPx(wattr(trh, "val")) : 0;
      h += hv ? `<tr style="height:${hv.toFixed(1)}px"${wattr(trh, "hRule") === "exact" ? ' data-exact="1"' : ""}>` : "<tr>";
      for (const c of cells) {
        const idx = allTc.indexOf(c.tc);
        if (c.hidden) { h += `<td hidden data-tci="${idx}"></td>`; continue; }
        const pr = wkid(c.tc, "tcPr");
        const shd = pr && wkid(pr, "shd") && wattr(wkid(pr, "shd"), "fill");
        const va = pr && wkid(pr, "vAlign") ? wattr(wkid(pr, "vAlign"), "val") : null;
        const st = [shd && shd !== "auto" ? `background:#${shd}` : "", va ? `vertical-align:${va === "center" ? "middle" : va}` : "", cellBorderCss(pr)].filter(Boolean).join(";");
        h += `<td data-tci="${idx}"${c.span > 1 ? ` colspan="${c.span}"` : ""}${c.rs > 1 ? ` rowspan="${c.rs}"` : ""}${st ? ` style="${st}"` : ""}>${this.blocks(c.tc)}</td>`;
      }
      h += "</tr>";
    });
    return h + "</table>";
  }

  // ghi nội dung đang sửa trên trang vào XML (không đóng gói)
  commit(pageEl) {
    const body = this.body;
    const sect = wkid(body, "sectPr");
    const newChildren = this.saveBlocks(pageEl);
    while (body.firstChild) body.removeChild(body.firstChild);
    for (const c of newChildren) body.appendChild(c);
    if (sect) body.appendChild(sect);
  }
  snapshot() { return this.body.cloneNode(true); }
  restore(snap) {
    const body = this.body;
    while (body.firstChild) body.removeChild(body.firstChild);
    for (const c of kids(snap)) body.appendChild(c.cloneNode(true));
  }

  // ------------------------------------------------------------- lưu
  async save(pageEl, opts = {}) {
    const format = opts.format || this.eqFormat || "times";
    const doc = this.doc;
    const body = this.body;
    const sect = wkid(body, "sectPr");
    const newChildren = this.saveBlocks(pageEl);
    while (body.firstChild) body.removeChild(body.firstChild);
    for (const c of newChildren) body.appendChild(c);
    if (sect) body.appendChild(sect);
    // xoá các file do lần xuất MathType trước thêm vào
    for (const p of this.mtAdded || []) this.zip.remove(p);
    this.mtAdded = [];
    // bỏ quan hệ + file MathType gốc không còn dùng (công thức đã đổi sang dạng Word khi mở)
    if (this.rels && this.stats.removedIds.size) {
      const baseXml = new XMLSerializer().serializeToString(doc);
      const still = new Set();
      for (const m of baseXml.matchAll(/r:(?:id|embed|link|pict)="([^"]+)"/g)) still.add(m[1]);
      for (const r of kids(this.rels.documentElement)) {
        const id = r.getAttribute("Id");
        if (this.stats.removedIds.has(id) && !still.has(id)) {
          const path = this.resolve(r.getAttribute("Target"));
          this.rels.documentElement.removeChild(r);
          const others = Object.entries(this.relMap).some(([k, v]) => k !== id && still.has(k) && this.resolve(v.target) === path);
          if (!others && path) this.zip.remove(path);
        }
      }
      this.stats.removedIds.clear();
    }
    // bản sao để ghi ra: đổi kiểu công thức mà không đụng tài liệu đang sửa
    let outDoc = doc, outRels = this.rels;
    if (format !== "cambria" || this.eqSizeHalfPts(opts.eqSize) || opts.inlineBig !== false) {
      outDoc = doc.cloneNode(true);
      const ob = wkid(outDoc.documentElement, "body");
      const sz = this.eqSizeHalfPts(opts.eqSize);
      if (format === "times") for (const om of Array.from(ob.getElementsByTagNameNS(NS_M, "oMath"))) toMathTypeStyle(om, "Times New Roman", { sz });
      else if (sz) for (const om of Array.from(ob.getElementsByTagNameNS(NS_M, "oMath"))) setMathSize(om, sz);
      if (format === "mathtype") {
        outRels = this.rels.cloneNode(true);
        await this.toMathTypeObjects(outDoc, ob, outRels, opts.onProgress);
      } else if (opts.inlineBig !== false) inlineFracSize(ob, sz || 26);
    }
    let xml = new XMLSerializer().serializeToString(outDoc);
    if (!xml.startsWith("<?xml")) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + xml;
    this.zip.file(this.part, xml);
    if (outRels) this.zip.file(this.relsPath, new XMLSerializer().serializeToString(outRels));
    if (this.newImgExt && this.newImgExt.size) {
      let ct = await this.zip.file("[Content_Types].xml").async("string");
      for (const ext of this.newImgExt) if (!new RegExp(`Extension="${ext}"`, "i").test(ct)) ct = ct.replace("</Types>", `<Default Extension="${ext}" ContentType="image/${ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext}"/></Types>`);
      this.zip.file("[Content_Types].xml", ct);
    }
    return this.zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  }

  // cỡ công thức khi lưu (nửa point): "auto" = cỡ chữ phổ biến nhất của văn bản, số = cỡ đó, "keep"/rỗng = giữ nguyên
  eqSizeHalfPts(v) {
    if (!v || v === "keep") return 0;
    if (v !== "auto") return Math.round(+v * 2) || 0;
    if (this._autoSz) return this._autoSz;
    const base = Math.round(((this.styleProps(this.defaultPStyle).r || {}).sz || (this.docDefaults && this.docDefaults.r && this.docDefaults.r.sz) || 12) * 2);
    const count = new Map();
    for (const r of Array.from(this.body.getElementsByTagNameNS(NS_W, "r"))) {
      const len = Array.from(r.getElementsByTagNameNS(NS_W, "t")).reduce((a, t) => a + t.textContent.length, 0);
      if (!len) continue;
      const sz = wkid(wkid(r, "rPr"), "sz");
      const v2 = sz ? +wattr(sz, "val") : base;
      count.set(v2, (count.get(v2) || 0) + len);
    }
    let best = base, n = -1;
    for (const [k, c] of count) if (c > n) { best = k; n = c; }
    return (this._autoSz = best);
  }

  // Đổi cả file: chỉ thay công thức Equation (OMML) bằng MathType, phần còn lại giữ nguyên từng byte XML
  async equationsToMathType(onProgress) {
    const outDoc = this.doc.cloneNode(true);
    const ob = wkid(outDoc.documentElement, "body");
    const rels = this.rels.cloneNode(true);
    this.mtAdded = [];
    const sz = this.eqSizeHalfPts(this.eqSize);
    if (sz) for (const om of Array.from(ob.getElementsByTagNameNS(NS_M, "oMath"))) setMathSize(om, sz);
    const n = await this.toMathTypeObjects(outDoc, ob, rels, onProgress);
    let xml = new XMLSerializer().serializeToString(outDoc);
    if (!xml.startsWith("<?xml")) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + xml;
    this.zip.file(this.part, xml);
    this.zip.file(this.relsPath, new XMLSerializer().serializeToString(rels));
    const blob = await this.zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    return { blob, count: n - (this.mtFailed || 0), failed: this.mtFailed || 0 };
  }

  // Thay mọi công thức Word bằng đối tượng MathType (Equation.DSMT4) + ảnh xem trước
  async toMathTypeObjects(outDoc, body, rels, onProgress) {
    for (const mp of Array.from(body.getElementsByTagNameNS(NS_M, "oMathPara"))) {
      // công thức riêng dòng: đoạn chỉ có công thức -> căn theo công thức (mặc định giữa)
      const p = mp.parentNode;
      if (p && p.localName === "p") {
        const others = kids(p).filter((k) => k !== mp && !(k.namespaceURI === NS_W && ["pPr", "bookmarkStart", "bookmarkEnd", "proofErr"].includes(k.localName)));
        const hasText = others.some((k) => (k.textContent || "").trim() || k.getElementsByTagNameNS(NS_W, "drawing").length || k.getElementsByTagNameNS(NS_W, "object").length);
        if (!hasText) {
          const jcv = mval(mp, "oMathParaPr", "jc", "centerGroup");
          const jc = { left: "left", right: "right" }[jcv] || "center";
          let ppr = wkid(p, "pPr");
          if (!ppr) { ppr = outDoc.createElementNS(NS_W, "w:pPr"); p.insertBefore(ppr, p.firstChild); }
          setChild(ppr, "jc", { val: jc }, PPR_ORDER);
        }
      }
      const oms = kids(mp).filter((k) => k.localName === "oMath");
      oms.forEach((om, j) => {
        if (j > 0) { const br = outDoc.createElementNS(NS_W, "w:r"); br.appendChild(outDoc.createElementNS(NS_W, "w:br")); mp.parentNode.insertBefore(br, mp); }
        mp.parentNode.insertBefore(om, mp);
      });
      mp.parentNode.removeChild(mp);
    }
    this.mtFailed = 0;
    const list = Array.from(body.getElementsByTagNameNS(NS_M, "oMath"));
    if (!list.length) return 0;
    if (!this.previewFn) throw new Error("thiếu bộ vẽ ảnh xem trước");
    const previews = await this.previewFn(list, onProgress);
    const root = outDoc.documentElement;
    const XMLNS = "http://www.w3.org/2000/xmlns/";
    if (!root.getAttributeNS(XMLNS, "v")) root.setAttributeNS(XMLNS, "xmlns:v", NS_V);
    if (!root.getAttributeNS(XMLNS, "o")) root.setAttributeNS(XMLNS, "xmlns:o", NS_O);
    let needShapetype = !Array.from(outDoc.getElementsByTagNameNS(NS_V, "shapetype")).some((s) => s.getAttribute("id") === "_x0000_t75");
    const base = this.part.split("/").slice(0, -1).join("/");
    const stamp = Date.now() % 1000000;
    const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
    const ns = `xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:v="${NS_V}" xmlns:o="${NS_O}"`;
    for (let i = 0; i < list.length; i++) {
      const om = list[i], pv = previews[i];
      let ole;
      try { ole = buildMathTypeOle(ommlToMtef(om)); } catch (e) { console.warn("MathType", e); this.mtFailed++; continue; } // giữ dạng Equation
      const n = i + 1;
      const oleName = `embeddings/oleObjectMD${n}.bin`, imgName = `media/imageMD${n}.png`;
      this.zip.file(`${base}/${oleName}`, ole); this.zip.file(`${base}/${imgName}`, pv.png);
      this.mtAdded.push(`${base}/${oleName}`, `${base}/${imgName}`);
      const oRid = `rIdMDo${n}`, iRid = `rIdMDi${n}`;
      for (const [id, type, target] of [[oRid, "oleObject", oleName], [iRid, "image", imgName]]) {
        const r = rels.createElementNS(NS_PR, "Relationship");
        r.setAttribute("Id", id); r.setAttribute("Type", REL + type); r.setAttribute("Target", target);
        rels.documentElement.appendChild(r);
      }
      const sid = `_x0000_i${30000 + n}`;
      const w = pv.w.toFixed(2), h = pv.h.toFixed(2);
      const st = needShapetype ? MT_SHAPETYPE : "";
      needShapetype = false;
      const x = `<w:r ${ns}><w:rPr><w:position w:val="${-Math.round(pv.descent * 2)}"/></w:rPr><w:object w:dxaOrig="${Math.round(pv.w * 20)}" w:dyaOrig="${Math.round(pv.h * 20)}">${st}` +
        `<v:shape id="${sid}" type="#_x0000_t75" style="width:${w}pt;height:${h}pt" o:ole=""><v:imagedata r:id="${iRid}" o:title=""/></v:shape>` +
        `<o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="${sid}" DrawAspect="Content" ObjectID="_${1800000000 + stamp * 1000 + n}" r:id="${oRid}"/></w:object></w:r>`;
      const run = outDoc.importNode(parseXml(x).documentElement, true);
      om.parentNode.replaceChild(run, om);
    }
    // kiểu nội dung cho .bin và .png
    const ctf = this.zip.file("[Content_Types].xml");
    let ct = await ctf.async("string");
    if (!/Extension="bin"/i.test(ct)) ct = ct.replace("</Types>", '<Default Extension="bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/></Types>');
    if (!/Extension="png"/i.test(ct)) ct = ct.replace("</Types>", '<Default Extension="png" ContentType="image/png"/></Types>');
    this.zip.file("[Content_Types].xml", ct);
    return list.length;
  }

  reindex(pageEl, newChildren) {
    // sau khi lưu: các khối vừa dựng lại trở thành "gốc" mới, xoá cờ sửa
    const blocks = Array.from(pageEl.children).filter((el) => !el.classList.contains("pgmark"));
    let j = 0;
    for (const el of blocks) {
      const node = newChildren[j++];
      if (!node) break;
      if (el.tagName === "P" && node.localName === "p") { this.nodes[+el.dataset.id] = node; el.dataset.dirty = ""; delete el.dataset.dirty; }
      else if (el.dataset.id !== undefined) this.nodes[+el.dataset.id] = node;
      el.querySelectorAll("[data-dirty]").forEach((d) => delete d.dataset.dirty);
      delete el.dataset.dirty;
      if (el.tagName === "TABLE") this.reindexTable(el, node);
    }
    this.eqs.forEach((e) => { if (e.edited) { e.node = e.savedNode || e.node; e.edited = null; } });
  }
  reindexTable(el, tbl) {
    const allTc = Array.from(tbl.getElementsByTagNameNS(NS_W, "tc"));
    for (const td of el.querySelectorAll(":scope > tbody > tr > td, :scope > tr > td")) {
      const tc = allTc[+td.dataset.tci];
      if (!tc) continue;
      const ps = kids(tc).filter((k) => k.namespaceURI === NS_W && (k.localName === "p" || k.localName === "tbl"));
      const bl = Array.from(td.children);
      bl.forEach((b, i) => { if (ps[i] && b.dataset.id !== undefined) this.nodes[+b.dataset.id] = ps[i]; });
    }
  }

  saveBlocks(container) {
    const out = [];
    let lastPpr = null;
    const usedSect = new Set();
    for (const el of Array.from(container.children)) {
      if (el.classList.contains("pgmark")) continue;
      const id = el.dataset.id !== undefined ? +el.dataset.id : null;
      const orig = id !== null ? this.nodes[id] : null;
      if (el.dataset.keep) { if (orig) out.push(orig.cloneNode(true)); continue; }
      if (el.tagName === "TABLE") {
        if (orig && !el.dataset.dirty) { out.push(orig.cloneNode(true)); continue; }
        if (orig) { out.push(this.saveTable(el, orig)); continue; }
        if (el.rows.length) out.push(this.buildTable(el));
        continue;
      }
      // mọi khối khác coi là đoạn văn
      if (el.dataset.raw && orig && !el.dataset.dirty) { out.push(orig.cloneNode(true)); continue; }
      if (orig && orig.localName === "p" && !el.dataset.dirty && !usedSect.has(id)) {
        usedSect.add(id);
        out.push(orig.cloneNode(true));
        lastPpr = wkid(orig, "pPr");
        continue;
      }
      const srcPpr = el.dataset.fresh ? null : orig && orig.localName === "p" ? wkid(orig, "pPr") : lastPpr;
      const p = this.buildPara(el, srcPpr, usedSect.has(id));
      if (id !== null) usedSect.add(id);
      lastPpr = wkid(p, "pPr");
      out.push(p);
    }
    return out;
  }

  saveTable(el, orig) {
    const clone = orig.cloneNode(true);
    if (el.dataset.borders) applyTableBorders(clone, el.dataset.borders);
    if (el.dataset.sized) applyTableSizes(clone, el);
    const cloneTc = Array.from(clone.getElementsByTagNameNS(NS_W, "tc"));
    const own = el.querySelectorAll(":scope > tbody > tr > td, :scope > tr > td");
    for (const td of own) {
      if (!td.dataset.dirty || td.hidden) continue;
      const tc = cloneTc[+td.dataset.tci];
      if (!tc) continue;
      const blocks = this.saveBlocks(td);
      for (const k of kids(tc)) if (!(k.namespaceURI === NS_W && k.localName === "tcPr")) tc.removeChild(k);
      if (!blocks.some((b) => b.localName === "p")) blocks.push(this.doc.createElementNS(NS_W, "w:p"));
      for (const b of blocks) tc.appendChild(b);
    }
    return clone;
  }

  W(name) { return this.doc.createElementNS(NS_W, "w:" + name); }

  buildPara(el, srcPpr, dropSect) {
    const p = this.W("p");
    let ppr = srcPpr ? srcPpr.cloneNode(true) : null;
    if (ppr && dropSect) { const s = wkid(ppr, "sectPr"); if (s) ppr.removeChild(s); }
    // thuộc tính đoạn đặt bởi công cụ soạn đề (thụt lề, tab, bỏ đánh số)
    if (el.dataset.ppr) {
      const ov = JSON.parse(el.dataset.ppr);
      if (!ppr) ppr = this.W("pPr");
      if (ov.nonum) noNumbering(ppr);
      if (ov.ind) setChild(ppr, "ind", ov.ind, PPR_ORDER);
      if (ov.tabs) setTabs(ppr, ov.tabs);
      if (ov.spacing) setChild(ppr, "spacing", ov.spacing, PPR_ORDER);
    }
    // căn lề theo HTML (thanh công cụ có thể đã đổi)
    const ta = el.style.textAlign;
    const val = ta && { left: "left", center: "center", right: "right", justify: "both" }[ta];
    if (val) { if (!ppr) ppr = this.W("pPr"); setChild(ppr, "jc", { val }, PPR_ORDER); }
    if (ppr) p.appendChild(ppr);
    const baseEl = el;
    const baseCs = getComputedStyle(baseEl);
    const ctx = { p, target: p, lastKey: null, lastRun: null };
    this.walkInline(el, ctx, null, baseCs);
    // bỏ <br> cuối cùng (chỗ giữ dòng của trình duyệt)
    const runs = wkids(p, "r");
    const last = runs[runs.length - 1];
    if (last && kids(last).length && kids(last)[kids(last).length - 1].localName === "br" && !wattr(kids(last)[kids(last).length - 1], "type") && el.lastChild && el.lastChild.nodeName === "BR") {
      last.removeChild(kids(last)[kids(last).length - 1]);
      if (!kids(last).some((k) => k.localName !== "rPr")) p.removeChild(last);
    }
    return p;
  }

  walkInline(node, ctx, runRprNode, baseCs) {
    for (const ch of Array.from(node.childNodes)) {
      if (ch.nodeType === 3) {
        const t = ch.textContent.replace(/​/g, "");
        if (t) {
          const rr = runRprNode || (ctx.prevRun ? { node: ctx.prevRun.node, el: ctx.prevRun.el, inherited: true } : null);
          this.addText(t, ch.parentElement, ctx, rr, baseCs);
        }
        continue;
      }
      if (ch.nodeType !== 1) continue;
      const el = ch;
      if (el.classList.contains("num") || el.classList.contains("num-tab")) continue;
      if (el.dataset.brk) { ctx.lastKey = null; const r = this.W("r"), b = this.W("br"); b.setAttributeNS(NS_W, "w:type", "page"); r.appendChild(b); ctx.target.appendChild(r); continue; }
      if (el.dataset.newimg) { ctx.lastKey = null; ctx.target.appendChild(this.imgRun(el)); continue; }
      if (el.dataset.eq) { ctx.lastKey = null; ctx.target.appendChild(this.eqNodeForSave(+el.dataset.eq)); continue; }
      if (el.dataset.k !== undefined) { ctx.lastKey = null; ctx.target.appendChild(this.nodes[+el.dataset.k].cloneNode(true)); continue; }
      if (el.classList.contains("tab")) { this.addSpecial("tab", el, ctx, runRprNode, baseCs); continue; }
      if (el.tagName === "BR") { this.addSpecial("br", el, ctx, runRprNode, baseCs); continue; }
      if (el.tagName === "IMG") continue;
      if (el.dataset.hl !== undefined) {
        const hl = this.nodes[+el.dataset.hl].cloneNode(false);
        ctx.target.appendChild(hl);
        const prev = ctx.target;
        ctx.target = hl; ctx.lastKey = null;
        this.walkInline(el, ctx, runRprNode, baseCs);
        ctx.target = prev; ctx.lastKey = null;
        continue;
      }
      let rn = runRprNode;
      if (el.dataset.r !== undefined) { rn = { node: this.nodes[+el.dataset.r], el }; ctx.prevRun = rn; }
      if (/^(P|DIV|LI|H\d)$/.test(el.tagName)) { // khối lồng (khi dán) -> xuống dòng
        this.walkInline(el, ctx, rn, baseCs);
        continue;
      }
      this.walkInline(el, ctx, rn, baseCs);
    }
  }

  rprFor(textParent, runRpr, baseCs) {
    // rPr = rPr gốc của run (nếu có) + khác biệt giữa kiểu hiển thị hiện tại và kiểu gốc
    const rpr = runRpr && runRpr.node ? runRpr.node.cloneNode(true) : this.W("rPr");
    // chữ gõ thêm ngoài run gốc: so với kiểu của đoạn, áp khác biệt lên rPr của run liền trước
    const ref = runRpr && !runRpr.inherited ? getComputedStyle(runRpr.el) : baseCs;
    const cs = getComputedStyle(textParent);
    const set = (name, attrs) => {
      let e = wkid(rpr, name);
      if (attrs === null) { if (e) rpr.removeChild(e); return; }
      if (!e) { e = this.W(name); insertRprChild(rpr, e); }
      for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(NS_W, "w:" + k, v);
    };
    const bold = +cs.fontWeight >= 600, rbold = +ref.fontWeight >= 600;
    if (bold !== rbold) set("b", bold ? {} : { val: "0" });
    const it = cs.fontStyle === "italic", rit = ref.fontStyle === "italic";
    if (it !== rit) set("i", it ? {} : { val: "0" });
    if (cs.color !== ref.color) set("color", { val: rgbHex(cs.color) });
    if (cs.fontSize !== ref.fontSize && !/sub|super/.test(cs.verticalAlign)) set("sz", { val: String(Math.round(parseFloat(cs.fontSize) * 0.75 * 2)) });
    // gạch chân / gạch ngang / chỉ số: dò các phần tử bao quanh
    let u = false, s = false, va = null;
    for (let e = textParent; e && e !== (runRpr ? runRpr.el : null) && !/^(P|TD|DIV)$/.test(e.tagName); e = e.parentElement) {
      if (!va && (e.tagName === "SUP" || getComputedStyle(e).verticalAlign === "super")) va = "superscript";
      if (!va && (e.tagName === "SUB" || getComputedStyle(e).verticalAlign === "sub")) va = "subscript";
    }
    // gạch chân / gạch ngang: xét cả run gốc (bấm U lần hai phải bỏ được gạch chân có sẵn trong file)
    for (let e = textParent; e && !/^(P|TD|DIV)$/.test(e.tagName); e = e.parentElement) {
      if (e.classList.contains("link")) continue;
      const d = getComputedStyle(e).textDecorationLine || "";
      if (/underline/.test(d) || e.tagName === "U") u = true;
      if (/line-through/.test(d) || e.tagName === "S" || e.tagName === "STRIKE") s = true;
    }
    const uEl = wkid(rpr, "u");
    if (u) { if (!uEl || wattr(uEl, "val") === "none") set("u", { val: "single" }); } else if (uEl) set("u", null);
    if (s) { if (!wkid(rpr, "strike")) set("strike", {}); } else { set("strike", null); set("dstrike", null); }
    if (va) set("vertAlign", { val: va });
    else if (runRpr && runRpr.el !== textParent && textParent.closest && !textParent.closest("sub,sup")) { /* giữ vertAlign gốc */ }
    return rpr;
  }

  addText(text, parent, ctx, runRpr, baseCs) {
    const rpr = this.rprFor(parent, runRpr, baseCs);
    const key = new XMLSerializer().serializeToString(rpr);
    const parts = text.replace(/ /g, " ").split("\t");
    let r;
    if (ctx.lastKey === key && ctx.lastRun && ctx.lastRun.parentNode === ctx.target) r = ctx.lastRun;
    else {
      r = this.W("r");
      if (kids(rpr).length) r.appendChild(rpr);
      ctx.target.appendChild(r);
      ctx.lastRun = r; ctx.lastKey = key;
    }
    parts.forEach((t, i) => {
      if (i > 0) r.appendChild(this.W("tab"));
      if (!t) return;
      const lastT = kids(r)[kids(r).length - 1];
      if (lastT && lastT.localName === "t") { lastT.textContent += t; return; }
      const te = this.W("t");
      te.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      te.textContent = t;
      r.appendChild(te);
    });
  }
  addSpecial(kind, el, ctx, runRpr, baseCs) {
    const parent = el.parentElement;
    const rpr = this.rprFor(parent, runRpr, baseCs);
    const key = new XMLSerializer().serializeToString(rpr);
    let r;
    if (ctx.lastKey === key && ctx.lastRun && ctx.lastRun.parentNode === ctx.target) r = ctx.lastRun;
    else { r = this.W("r"); if (kids(rpr).length) r.appendChild(rpr); ctx.target.appendChild(r); ctx.lastRun = r; ctx.lastKey = key; }
    r.appendChild(this.W(kind));
  }

  eqNodeForSave(id) {
    const e = this.eqs.get(id);
    if (!e.edited) return e.node.cloneNode(true);
    if (!e.node) return parseFrag(this.doc, e.edited);
    const om = parseFrag(this.doc, e.edited);
    let out = om;
    if (e.node.localName === "oMathPara") {
      out = e.node.cloneNode(false);
      const pr = kids(e.node).find((k) => k.localName === "oMathParaPr");
      if (pr) out.appendChild(pr.cloneNode(true));
      out.appendChild(om);
    }
    e.savedNode = out;
    return out.cloneNode(true);
  }
}

// thứ tự con trong w:rPr / w:pPr theo schema
const RPR_ORDER = ["rStyle", "rFonts", "b", "bCs", "i", "iCs", "caps", "smallCaps", "strike", "dstrike", "outline", "shadow", "emboss", "imprint", "noProof", "snapToGrid", "vanish", "webHidden", "color", "spacing", "w", "kern", "position", "sz", "szCs", "highlight", "u", "effect", "bdr", "shd", "fitText", "vertAlign", "rtl", "cs", "em", "lang", "eastAsianLayout", "specVanish", "oMath"];
const PPR_ORDER = ["pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl", "numPr", "suppressLineNumbers", "pBdr", "shd", "tabs", "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct", "topLinePunct", "autoSpaceDE", "autoSpaceDN", "bidi", "adjustRightInd", "snapToGrid", "spacing", "ind", "contextualSpacing", "mirrorIndents", "suppressOverlap", "jc", "textDirection", "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr", "sectPr", "pPrChange"];
// ------------------------------------------------------------ viền bảng
const TBL_SIDES = ["top", "left", "bottom", "right", "insideH", "insideV"];
const TBLPR_ORDER = ["tblStyle", "tblpPr", "tblOverlap", "bidiVisual", "tblStyleRowBandSize", "tblStyleColBandSize", "tblW", "jc", "tblCellSpacing", "tblInd", "tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook", "tblCaption", "tblDescription", "tblPrChange"];
const BORDER_MODES = { all: TBL_SIDES, none: [], outer: ["top", "left", "bottom", "right"], inner: ["insideH", "insideV"], horiz: ["top", "bottom", "insideH"] };
const bdOn = (e) => !!e && !["nil", "none"].includes(wattr(e, "val") || "nil");
function tblBorderSides(tpr) {
  const base = /Grid|Table/i.test(wattr(wkid(tpr, "tblStyle"), "val") || "");
  const tb = tpr && wkid(tpr, "tblBorders");
  const o = {};
  for (const k of TBL_SIDES) { const e = tb && (wkid(tb, k) || (k === "left" ? wkid(tb, "start") : k === "right" ? wkid(tb, "end") : null)); o[k] = e ? bdOn(e) : base; }
  return o;
}
function cellBorderCss(tcPr) {
  const tb = tcPr && wkid(tcPr, "tcBorders");
  if (!tb) return "";
  const out = [];
  for (const k of ["top", "left", "bottom", "right"]) {
    const e = wkid(tb, k) || (k === "left" ? wkid(tb, "start") : k === "right" ? wkid(tb, "end") : null);
    if (!e) continue;
    out.push(bdOn(e) ? `border-${k}:1px solid ${wattr(e, "color") && wattr(e, "color") !== "auto" ? "#" + wattr(e, "color") : "#000"}` : `border-${k}-style:hidden`);
  }
  return out.join(";");
}
// đặt viền cho cả bảng (tất cả / không / ngoài / trong / ngang); bỏ viền riêng từng ô để kiểu mới có hiệu lực
function applyTableBorders(tbl, mode) {
  const on = BORDER_MODES[mode];
  if (!on) return;
  const d = tbl.ownerDocument;
  let tpr = wkid(tbl, "tblPr");
  if (!tpr) { tpr = mkW(d, "tblPr"); tbl.insertBefore(tpr, tbl.firstChild); }
  const old = wkid(tpr, "tblBorders");
  if (old) tpr.removeChild(old);
  const b = mkW(d, "tblBorders");
  for (const k of TBL_SIDES) b.appendChild(on.includes(k) ? mkW(d, k, { val: "single", sz: 4, space: 0, color: "000000" }) : mkW(d, k, { val: "nil" }));
  insertOrdered(tpr, b, TBLPR_ORDER);
  for (const tc of Array.from(tbl.getElementsByTagNameNS(NS_W, "tc"))) {
    let t = tc.parentNode; while (t && t.localName !== "tbl") t = t.parentNode;
    if (t !== tbl) continue; // bảng lồng bên trong giữ nguyên
    const pr = wkid(tc, "tcPr"), cb = pr && wkid(pr, "tcBorders");
    if (cb) pr.removeChild(cb);
  }
}

// độ rộng cột (từ <col> của bảng HTML) và chiều cao hàng (style height của <tr>) -> tblGrid, tcW, trHeight
function applyTableSizes(tbl, el) {
  const d = tbl.ownerDocument;
  const cols = Array.from(el.querySelectorAll(":scope > colgroup > col")).map((c) => parseFloat(c.style.width) || 0);
  const own = (name, parent) => kids(parent).filter((k) => k.namespaceURI === NS_W && k.localName === name);
  let tpr = wkid(tbl, "tblPr");
  if (!tpr) { tpr = mkW(d, "tblPr"); tbl.insertBefore(tpr, tbl.firstChild); }
  if (cols.length && cols.every((w) => w > 0)) {
    const tw = cols.map((w) => Math.round(w * 15));
    let grid = wkid(tbl, "tblGrid");
    if (!grid) { grid = mkW(d, "tblGrid"); tbl.insertBefore(grid, tpr.nextSibling); }
    while (grid.firstChild) grid.removeChild(grid.firstChild);
    for (const w of tw) grid.appendChild(mkW(d, "gridCol", { w }));
    for (const tr of own("tr", tbl)) {
      const trPr = wkid(tr, "trPr");
      let col = trPr && wkid(trPr, "gridBefore") ? +wattr(wkid(trPr, "gridBefore"), "val") || 0 : 0;
      for (const tc of own("tc", tr)) {
        let pr = wkid(tc, "tcPr");
        if (!pr) { pr = mkW(d, "tcPr"); tc.insertBefore(pr, tc.firstChild); }
        const span = wkid(pr, "gridSpan") ? +wattr(wkid(pr, "gridSpan"), "val") || 1 : 1;
        const w = tw.slice(col, col + span).reduce((a, b) => a + b, 0);
        if (w) setChild(pr, "tcW", { w, type: "dxa" }, ["cnfStyle", "tcW", "gridSpan", "hMerge", "vMerge", "tcBorders", "shd", "noWrap", "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark"]);
        col += span;
      }
    }
    setChild(tpr, "tblW", { w: tw.reduce((a, b) => a + b, 0), type: "dxa" }, TBLPR_ORDER);
    setChild(tpr, "tblLayout", { type: "fixed" }, TBLPR_ORDER);
  }
  const htmlRows = Array.from(el.querySelectorAll(":scope > tbody > tr, :scope > tr")).filter((r) => !r.classList.contains("pgsp"));
  own("tr", tbl).forEach((tr, i) => {
    const hr = htmlRows[i];
    if (!hr || hr.dataset.h === undefined) return;
    const h = parseFloat(hr.dataset.h) || 0;
    let trPr = wkid(tr, "trPr");
    if (!h) { if (trPr && wkid(trPr, "trHeight")) trPr.removeChild(wkid(trPr, "trHeight")); return; }
    if (!trPr) { trPr = mkW(d, "trPr"); const first = own("tc", tr)[0] || null; tr.insertBefore(trPr, wkid(tr, "tblPrEx") ? wkid(tr, "tblPrEx").nextSibling : tr.firstChild); }
    setChild(trPr, "trHeight", { val: Math.round(h * 15), hRule: hr.dataset.exact ? "exact" : "atLeast" }, ["cnfStyle", "divId", "gridBefore", "gridAfter", "wBefore", "wAfter", "cantSplit", "trHeight", "tblHeader", "tblCellSpacing", "jc", "hidden", "ins", "del", "trPrChange"]);
  });
}

function insertOrdered(parent, el, order) {
  const idx = order.indexOf(el.localName);
  for (const k of kids(parent)) {
    if (order.indexOf(k.localName) > idx) { parent.insertBefore(el, k); return; }
  }
  parent.appendChild(el);
}
const insertRprChild = (p, e) => insertOrdered(p, e, RPR_ORDER);
const insertPprChild = (p, e) => insertOrdered(p, e, PPR_ORDER);

function rgbHex(c) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  if (!m) return "000000";
  return [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, "0")).join("").toUpperCase();
}
function cssFont(f) { return `'${String(f).replace(/'/g, "")}', 'Times New Roman', Times, serif`; }
const HL = { yellow: "#ffff00", green: "#00ff00", cyan: "#00ffff", magenta: "#ff00ff", blue: "#0000ff", red: "#ff0000", darkBlue: "#000080",
  darkCyan: "#008080", darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000", darkYellow: "#808000", darkGray: "#808080", lightGray: "#c0c0c0", black: "#000000" };
const BULLET = { "": "•", "": "▪", "": "➢", "": "❖", "": "✓", "o": "◦", "": "■", "": "□", "-": "–", "": "–" };
function fmtNum(n, fmt) {
  const alpha = (n, up) => { let s = ""; while (n > 0) { n--; s = String.fromCharCode((up ? 65 : 97) + (n % 26)) + s; n = Math.floor(n / 26); } return s; };
  const roman = (n) => { const t = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]; let s = ""; for (const [v, r] of t) while (n >= v) { s += r; n -= v; } return s; };
  switch (fmt) {
    case "upperLetter": return alpha(n, true);
    case "lowerLetter": return alpha(n, false);
    case "upperRoman": return roman(n);
    case "lowerRoman": return roman(n).toLowerCase();
    case "decimalZero": return String(n).padStart(2, "0");
    default: return String(n);
  }
}

;
// Công cụ soạn đề: canh đáp án, chuẩn hoá đề, tài liệu mới. Thao tác trực tiếp trên XML của Word.
const TW_CM = 567;                 // twip / cm
const pxTw = (px) => Math.round(px * 15);
const OBJ = "￼";
const RE_PART = /^\s*(PHẦN|Phần|PHAN)\s+([IVX]+|\d+)\b/;
const RE_QTEXT = /^\s*Câu\s*(\d+)\s*[.:)]?[ \t ]*/i;

// ------------------------------------------------------------ nguyên tử trong đoạn
function atomText(n) {
  if (n.namespaceURI === NS_M) return n.localName === "oMath" || n.localName === "oMathPara" ? OBJ : "";
  if (n.namespaceURI !== NS_W) return "";
  switch (n.localName) {
    case "r": {
      let s = "";
      for (const k of kids(n)) {
        if (k.namespaceURI !== NS_W) { if (k.localName === "AlternateContent") s += OBJ; continue; }
        if (k.localName === "t") s += k.textContent;
        else if (k.localName === "tab") s += "\t";
        else if (k.localName === "br" || k.localName === "cr") s += "\n";
        else if (k.localName === "sym") s += "?";
        else if (["drawing", "pict", "object"].includes(k.localName)) s += OBJ;
      }
      return s;
    }
    case "hyperlink": case "ins": case "smartTag": return kids(n).map(atomText).join("");
    default: return "";
  }
}
// Tách mỗi run thành các run chỉ chứa một phần tử nội dung
function explodePara(p) {
  for (const r of wkids(p, "r")) {
    const content = kids(r).filter((k) => !(k.namespaceURI === NS_W && k.localName === "rPr"));
    if (content.length <= 1) continue;
    const rpr = wkid(r, "rPr");
    for (let i = content.length - 1; i >= 1; i--) {
      const nr = r.ownerDocument.createElementNS(NS_W, "w:r");
      if (rpr) nr.appendChild(rpr.cloneNode(true));
      nr.appendChild(content[i]);
      r.parentNode.insertBefore(nr, r.nextSibling);
    }
  }
}
function atoms(p) {
  const out = [];
  let pos = 0;
  for (const n of kids(p)) {
    if (n.namespaceURI === NS_W && n.localName === "pPr") continue;
    const t = atomText(n);
    out.push({ node: n, text: t, start: pos, end: pos + t.length });
    pos += t.length;
  }
  return out;
}
const paraText = (p) => atoms(p).map((a) => a.text).join("");
function textRunT(r) { const c = kids(r).filter((k) => k.localName !== "rPr"); return c.length === 1 && c[0].localName === "t" && c[0].namespaceURI === NS_W ? c[0] : null; }
// cắt đoạn tại vị trí ký tự idx (nếu rơi vào giữa một run chữ)
function cutAt(p, idx) {
  for (const a of atoms(p)) {
    if (idx > a.start && idx < a.end) {
      const t = a.node.localName === "r" ? textRunT(a.node) : null;
      if (!t) return;
      const off = idx - a.start;
      const nr = a.node.cloneNode(true);
      const nt = textRunT(nr);
      nt.textContent = t.textContent.slice(off);
      t.textContent = t.textContent.slice(0, off);
      setPreserve(t); setPreserve(nt);
      a.node.parentNode.insertBefore(nr, a.node.nextSibling);
      return;
    }
  }
}
function nodesBetween(p, s, e) { return atoms(p).filter((a) => a.start >= s && a.end <= e && (a.end > a.start || (a.start > s && a.start < e))).map((a) => a.node); }
function setPreserve(t) { t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve"); }
function removeRange(p, s, e) { cutAt(p, e); cutAt(p, s); for (const n of nodesBetween(p, s, e)) n.parentNode.removeChild(n); }

// ------------------------------------------------------------ tạo phần tử
function mkW(doc, name, attrs) {
  const e = doc.createElementNS(NS_W, "w:" + name);
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(NS_W, "w:" + k, String(v));
  return e;
}
function setChild(parent, name, attrs, order) {
  let e = wkid(parent, name);
  if (e) parent.removeChild(e);
  if (attrs === null) return null;
  e = mkW(parent.ownerDocument, name, attrs);
  insertOrdered(parent, e, order);
  return e;
}
function ensurePpr(p) {
  let ppr = wkid(p, "pPr");
  if (!ppr) { ppr = mkW(p.ownerDocument, "pPr"); p.insertBefore(ppr, p.firstChild); }
  return ppr;
}
function setTabs(ppr, posList) {
  const old = wkid(ppr, "tabs");
  if (old) ppr.removeChild(old);
  if (!posList || !posList.length) return;
  const tabs = mkW(ppr.ownerDocument, "tabs");
  for (const pos of posList) tabs.appendChild(mkW(ppr.ownerDocument, "tab", { val: "left", pos: Math.round(pos) }));
  insertOrdered(ppr, tabs, PPR_ORDER);
}
function noNumbering(ppr) {
  const old = wkid(ppr, "numPr");
  if (old) ppr.removeChild(old);
  const np = mkW(ppr.ownerDocument, "numPr");
  np.appendChild(mkW(ppr.ownerDocument, "ilvl", { val: 0 }));
  np.appendChild(mkW(ppr.ownerDocument, "numId", { val: 0 }));
  insertOrdered(ppr, np, PPR_ORDER);
}
// rPr cho nhãn (Câu 1:, A., a)) dựa trên rPr của chữ bên cạnh để giữ font/cỡ
function labelRpr(doc, base, { bold = true, color = "0000FF", underline = false } = {}) {
  const r = base ? base.cloneNode(true) : mkW(doc, "rPr");
  for (const n of ["b", "bCs", "i", "iCs", "u", "color", "highlight", "shd", "vertAlign", "strike", "rStyle"]) { const e = wkid(r, n); if (e) r.removeChild(e); }
  if (bold) { insertRprChild(r, mkW(doc, "b")); insertRprChild(r, mkW(doc, "bCs")); }
  if (color) insertRprChild(r, mkW(doc, "color", { val: color }));
  if (underline) insertRprChild(r, mkW(doc, "u", { val: "single" }));
  return r;
}
function mkRun(doc, text, rpr) {
  const r = mkW(doc, "r");
  if (rpr && kids(rpr).length) r.appendChild(rpr);
  if (text === "\t") r.appendChild(mkW(doc, "tab"));
  else { const t = mkW(doc, "t"); t.textContent = text; setPreserve(t); r.appendChild(t); }
  return r;
}
function firstTextRpr(nodes) {
  for (const n of nodes) if (n.localName === "r" && n.namespaceURI === NS_W && textRunT(n)) return wkid(n, "rPr");
  return null;
}
function isMarkedCorrect(rpr) {
  if (!rpr) return false;
  const u = wkid(rpr, "u");
  if (u && wattr(u, "val") !== "none") return true;
  const hl = wkid(rpr, "highlight");
  if (hl && wattr(hl, "val") !== "none") return true;
  const shd = wkid(rpr, "shd");
  if (shd && wattr(shd, "fill") && !/^(auto|FFFFFF)$/i.test(wattr(shd, "fill"))) return true;
  const c = wkid(rpr, "color");
  if (c) { const v = (wattr(c, "val") || "").toUpperCase(); if (/^[0-9A-F]{6}$/.test(v)) { const R = parseInt(v.slice(0, 2), 16), G = parseInt(v.slice(2, 4), 16), B = parseInt(v.slice(4), 16); if (R > 150 && G < 90 && B < 90) return true; } }
  return false;
}

// ------------------------------------------------------------ tìm câu hỏi
function scanQuestions(D) {
  const body = D.body;
  const blocks = kids(body).filter((n) => n.namespaceURI === NS_W && (n.localName === "p" || n.localName === "tbl"));
  const qs = [];
  let cur = null, part = 0;
  for (const b of blocks) {
    if (b.localName !== "p") { if (cur) cur.items.push(b); continue; }
    const text = paraText(b);
    if (RE_PART.test(text)) { part++; cur = null; b.__part = true; continue; }
    const pp = D.paraProps(b);
    const auto = !!(pp.lvl && /Câu/i.test(pp.lvl.text || ""));
    const m = RE_QTEXT.exec(text);
    if (auto || m) {
      const orig = auto ? +((/(\d+)/.exec(b.__numLabel || "") || [])[1] || 0) : +m[1];
      cur = { p: b, auto, labelLen: auto ? 0 : m[0].length, part, orig, items: [] };
      qs.push(cur);
      continue;
    }
    if (cur) cur.items.push(b);
  }
  return qs;
}

// Tìm các nhãn A. B. C. D. theo đúng thứ tự trong các đoạn đáp án của câu
function findOptions(q) {
  const paras = [];
  let started = false;
  for (const b of q.items) {
    if (b.localName !== "p") { if (started) break; continue; }
    const t = paraText(b);
    if (/^[\s ]*[A-D][\s ]*[.)]/.test(t)) { started = true; paras.push(b); if (paras.length >= 4) break; continue; }
    if (started) break;
  }
  if (!paras.length) return null;
  const letters = "ABCD";
  const labels = [];
  let want = 0;
  for (const p of paras) {
    const t = paraText(p);
    const re = /(^|[\t\u00a0 ]+|[.;])([A-D])[ \u00a0]*[.)]/g;
    let m;
    while ((m = re.exec(t)) && want < 4) {
      if (m[2] !== letters[want]) continue;
      const lstart = m.index + m[1].length;
      const after = t[m.index + m[0].length];
      const atStart = !/\S/.test(t.slice(0, lstart));
      // nhãn giữa dòng phải có khoảng trắng/công thức theo sau (tránh "…điểm D." cuối câu)
      if (!atStart && (after === undefined || !/[\s\u00a0\uFFFC]/.test(after))) continue;
      labels.push({ p, letter: m[2], start: lstart, end: m.index + m[0].length });
      want++;
    }
  }
  if (labels.length !== 4) return null;
  // phạm vi nội dung của từng phương án
  for (let i = 0; i < 4; i++) {
    const L = labels[i], t = paraText(L.p);
    let s = L.end;
    while (s < t.length && /[ \t ]/.test(t[s])) s++;
    let e = i < 3 && labels[i + 1].p === L.p ? labels[i + 1].start : t.length;
    while (e > s && /[ \t \n]/.test(t[e - 1])) e--;
    L.cs = s; L.ce = e;
  }
  return { paras, labels };
}

// ------------------------------------------------------------ đo độ rộng
function measureOptions(D, pageEl, jobs) {
  // jobs: [{p, nodes: [..xml inline..]}] -> độ rộng px
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;left:-99999px;top:0;visibility:hidden;white-space:nowrap";
  let html = "";
  for (const j of jobs) {
    const { R } = D.paraProps(j.p);
    let inner = "";
    for (const n of j.nodes) {
      if (n.namespaceURI === NS_M) inner += D.eqHtml(n);
      else if (n.localName === "r") inner += D.run(n, R);
      else if (n.localName === "hyperlink") inner += D.inlines(n, R);
    }
    html += `<div style="display:inline-block;font-size:${R.sz || 11}pt;font-family:${cssFont(D.fontName(R))}"><b>A.&nbsp;</b>${inner}</div><br>`;
  }
  box.innerHTML = html;
  pageEl.appendChild(box);
  const scale = pageEl.getBoundingClientRect().width / pageEl.offsetWidth || 1;
  const ws = Array.from(box.children).filter((c) => c.tagName === "DIV").map((c) => c.getBoundingClientRect().width / scale);
  box.remove();
  return ws;
}

// ------------------------------------------------------------ canh đáp án
function alignAnswers(D, pageEl, opts = {}) {
  const qs = opts.questions || scanQuestions(D);
  const pageTw = { w: pxTw(D.page.w), ml: pxTw(D.page.ml), mr: pxTw(D.page.mr) };
  const contentTw = pageTw.w - pageTw.ml - pageTw.mr;
  const found = [];
  for (const q of qs) {
    const o = findOptions(q);
    if (!o) continue;
    for (const p of o.paras) explodePara(p);
    found.push({ q, o });
  }
  // đo tất cả trong một lần
  const jobs = [];
  for (const f of found) {
    f.nodes = f.o.labels.map((L) => {
      // cắt tại ranh giới để lấy đúng các nút
      cutAt(L.p, L.ce); cutAt(L.p, L.cs); cutAt(L.p, L.end); cutAt(L.p, L.start);
      return nodesBetween(L.p, L.cs, L.ce);
    });
    f.nodes.forEach((ns) => jobs.push({ p: f.o.paras[0], nodes: ns }));
  }
  const widths = measureOptions(D, pageEl, jobs);
  let wi = 0, stats = { q: 0, c4: 0, c2: 0, c1: 0 };
  for (const f of found) {
    const w = f.nodes.map(() => widths[wi++]);
    const first = f.o.paras[0];
    const qP = D.paraProps(f.q.p).P;
    let Ltw = opts.indentTw != null ? opts.indentTw : pxTw(qP.indL || 0);
    if (!Ltw) Ltw = pxTw(D.paraProps(first).P.indL || 0);
    const colTw = (contentTw - Ltw) / 4;
    const gapPx = 14;
    const maxPx = Math.max(...w) + gapPx;
    let cols = opts.cols || 0;
    if (!cols) cols = maxPx <= colTw / 15 ? 4 : maxPx <= (2 * colTw) / 15 ? 2 : 1;
    stats["c" + cols]++; stats.q++;
    // lấy nhãn: đáp án đúng (gạch chân / tô đỏ / tô sáng) giữ gạch chân
    const doc = D.doc;
    const opt = f.o.labels.map((L, i) => {
      const labNodes = nodesBetween(L.p, L.start, L.end);
      const labRpr = firstTextRpr(labNodes);
      const contentNodes = f.nodes[i];
      const baseRpr = firstTextRpr(contentNodes) || labRpr;
      return { letter: L.letter, correct: isMarkedCorrect(labRpr), nodes: contentNodes, baseRpr };
    });
    // đoạn mới
    const perLine = cols;
    const lines = [];
    for (let i = 0; i < 4; i += perLine) lines.push(opt.slice(i, i + perLine));
    const newPs = lines.map((line) => {
      const p = mkW(doc, "p");
      const srcPpr = wkid(first, "pPr");
      const ppr = srcPpr ? srcPpr.cloneNode(true) : mkW(doc, "pPr");
      p.appendChild(ppr);
      const s = wkid(ppr, "sectPr"); if (s) ppr.removeChild(s);
      const np = wkid(ppr, "numPr"); if (np) ppr.removeChild(np);
      setChild(ppr, "ind", { left: Math.round(Ltw) }, PPR_ORDER);
      const stops = [];
      for (let k = 1; k < 4; k++) if (perLine === 4 || (perLine === 2 && k === 2)) stops.push(Ltw + k * colTw);
      setTabs(ppr, perLine === 1 ? [] : stops);
      line.forEach((op, j) => {
        if (j > 0) p.appendChild(mkRun(doc, "\t", op.baseRpr ? labelRpr(doc, op.baseRpr, { bold: false, color: null }) : null));
        p.appendChild(mkRun(doc, op.letter + ".", labelRpr(doc, op.baseRpr, { underline: op.correct })));
        p.appendChild(mkRun(doc, " ", op.baseRpr ? labelRpr(doc, op.baseRpr, { bold: false, color: null }) : null));
        for (const n of op.nodes) p.appendChild(n);
      });
      return p;
    });
    // thay các đoạn cũ
    const anchor = f.o.paras[0];
    for (const np of newPs) anchor.parentNode.insertBefore(np, anchor);
    for (const old of f.o.paras) if (old.parentNode) old.parentNode.removeChild(old);
    f.q.items = f.q.items.filter((b) => !f.o.paras.includes(b));
  }
  return stats;
}

// ------------------------------------------------------------ chuẩn hoá
function cleanSpaces(p) {
  explodePara(p);
  const runs = atoms(p).filter((a) => a.node.localName === "r" && textRunT(a.node));
  const at = atoms(p);
  // trong từng run
  for (const a of runs) {
    const t = textRunT(a.node);
    t.textContent = t.textContent.replace(/ {2,}/g, " ").replace(/ +([.,;:?!])/g, "$1").replace(/\( +/g, "(");
  }
  // giữa các run chữ liền nhau
  let prev = null;
  for (const a of atoms(p)) {
    const t = a.node.localName === "r" ? textRunT(a.node) : null;
    if (!t) { prev = a.text === "" ? prev : null; continue; }
    if (prev) {
      if (/ $/.test(prev.textContent) && /^ /.test(t.textContent)) t.textContent = t.textContent.slice(1);
      if (/ $/.test(prev.textContent) && /^[.,;:?!]/.test(t.textContent)) prev.textContent = prev.textContent.slice(0, -1);
    }
    prev = t;
  }
  // đầu và cuối đoạn
  const list = atoms(p);
  for (const a of list) { const t = a.node.localName === "r" ? textRunT(a.node) : null; if (a.text === "") continue; if (!t) break; t.textContent = t.textContent.replace(/^[  ]+/, ""); if (t.textContent) break; }
  for (const a of list.slice().reverse()) { const t = a.node.localName === "r" ? textRunT(a.node) : null; if (a.text === "") continue; if (!t) break; t.textContent = t.textContent.replace(/[  ]+$/, ""); if (t.textContent) break; }
  for (const a of atoms(p)) { const t = a.node.localName === "r" ? textRunT(a.node) : null; if (t) { setPreserve(t); if (!t.textContent) a.node.parentNode.removeChild(a.node); } }
}
function isEmptyPara(p) {
  const ppr = wkid(p, "pPr");
  if (ppr && wkid(ppr, "sectPr")) return false;
  const t = paraText(p);
  if (t.includes(OBJ) || /\n/.test(t)) return false;
  if (p.getElementsByTagNameNS(NS_W, "br").length) return false;
  return !t.replace(/[\s ]/g, "");
}
function mergeRuns(p) {
  // gộp run chữ liền nhau có rPr giống hệt
  const ser = new XMLSerializer();
  let prev = null, prevKey = null;
  for (const n of kids(p)) {
    const t = n.localName === "r" && n.namespaceURI === NS_W ? textRunT(n) : null;
    if (!t) { prev = null; continue; }
    const rpr = wkid(n, "rPr");
    const key = rpr ? ser.serializeToString(rpr) : "";
    if (prev && key === prevKey) { const pt = textRunT(prev); pt.textContent += t.textContent; setPreserve(pt); p.removeChild(n); continue; }
    prev = n; prevKey = key;
  }
}

function normalizeExam(D, pageEl, o) {
  const doc = D.doc;
  const st = { renum: 0, aligned: null, removedEmpty: 0, ds: 0 };
  const body = D.body;
  // 1) dọn khoảng trắng & dòng trống
  if (o.spaces) {
    for (const p of wkids(body, "p")) cleanSpaces(p);
    const blocks = kids(body);
    blocks.forEach((b, i) => {
      if (b.localName === "p" && b.namespaceURI === NS_W && isEmptyPara(b)) {
        const prev = blocks[i - 1];
        if (prev && prev.localName === "tbl") return;
        if (i === blocks.length - 1 || (blocks[i + 1] && blocks[i + 1].localName === "sectPr")) return;
        body.removeChild(b); st.removedEmpty++;
      }
    });
  }
  // 2) đánh số câu dạng chữ "Câu N:" in đậm xanh, thụt treo
  D.render(); // tính số thứ tự đang hiển thị của các câu đánh số tự động
  let qs = scanQuestions(D);
  const L = Math.round(o.indentCm * TW_CM);
  if (o.renumber) {
    let n = 0, lastPart = -1, lastOrig = 0;
    for (const q of qs) {
      if (o.mode === "parts" && q.part !== lastPart) n = 0;
      else if (o.mode === "auto" && q.orig && (q.orig === 1 || q.orig < lastOrig) && n > 0) n = 0;
      n++;
      lastPart = q.part; lastOrig = q.orig || lastOrig + 1;
      const p = q.p;
      explodePara(p);
      const ppr = ensurePpr(p);
      if (q.auto) noNumbering(ppr);
      if (q.labelLen) removeRange(p, 0, q.labelLen);
      // bỏ khoảng trắng/tab đầu đoạn còn sót
      const t0 = paraText(p);
      const lead = t0.length - t0.replace(/^[\s ]+/, "").length;
      if (lead) removeRange(p, 0, lead);
      const base = firstTextRpr(atoms(p).map((a) => a.node));
      const firstContent = kids(p).find((k) => !(k.namespaceURI === NS_W && k.localName === "pPr"));
      const lab = mkRun(doc, `Câu ${n}${o.sep}`, labelRpr(doc, base));
      const tab = mkRun(doc, "\t", base ? labelRpr(doc, base, { bold: false, color: null }) : null);
      p.insertBefore(lab, firstContent || null);
      p.insertBefore(tab, firstContent || null);
      setChild(ppr, "ind", { left: L, hanging: L }, PPR_ORDER);
      setTabs(ppr, [L]);
      st.renum++;
    }
    qs = scanQuestions(D);
  }
  // 3) nhãn a) b) c) d) của câu đúng/sai
  if (o.dsLabels) {
    for (const q of qs) {
      for (const b of q.items) {
        if (b.localName !== "p") continue;
        const t = paraText(b);
        const m = /^[\s ]*([a-d])[  ]*\)[  \t]*/.exec(t);
        if (!m) continue;
        explodePara(b);
        const base = firstTextRpr(nodesBetween(b, m[0].length, t.length)) || firstTextRpr(atoms(b).map((a) => a.node));
        const labRpr0 = firstTextRpr(nodesBetween(b, 0, m[0].length));
        removeRange(b, 0, m[0].length);
        const firstContent = kids(b).find((k) => !(k.namespaceURI === NS_W && k.localName === "pPr"));
        b.insertBefore(mkRun(doc, `${m[1]})`, labelRpr(doc, base, { color: null, underline: isMarkedCorrect(labRpr0) })), firstContent || null);
        b.insertBefore(mkRun(doc, " ", base ? labelRpr(doc, base, { bold: false, color: null }) : null), firstContent || null);
        const ppr = ensurePpr(b);
        setChild(ppr, "ind", { left: L }, PPR_ORDER);
        st.ds++;
      }
    }
  }
  // 4) font toàn bài
  if (o.font) {
    const setFont = (rpr) => {
      const f = setChild(rpr, "rFonts", { ascii: o.font, hAnsi: o.font, cs: o.font }, RPR_ORDER);
      setChild(rpr, "sz", { val: o.size * 2 }, RPR_ORDER);
      setChild(rpr, "szCs", { val: o.size * 2 }, RPR_ORDER);
      return f;
    };
    for (const r of Array.from(body.getElementsByTagNameNS(NS_W, "r"))) {
      let rpr = wkid(r, "rPr");
      if (!rpr) { rpr = mkW(doc, "rPr"); r.insertBefore(rpr, r.firstChild); }
      setFont(rpr);
    }
    // cỡ chữ của công thức
    for (const r of Array.from(body.getElementsByTagNameNS(NS_M, "r"))) {
      const rpr = wkid(r, "rPr");
      if (rpr) { setChild(rpr, "sz", { val: o.size * 2 }, RPR_ORDER); setChild(rpr, "szCs", { val: o.size * 2 }, RPR_ORDER); }
    }
  }
  // 5) khổ giấy
  if (o.page) {
    const sect = wkid(body, "sectPr");
    if (sect) {
      const SECT_ORDER = ["headerReference", "footerReference", "footnotePr", "endnotePr", "type", "pgSz", "pgMar", "paperSrc", "pgBorders", "lnNumType", "pgNumType", "cols", "formProt", "vAlign", "noEndnote", "titlePg", "textDirection", "bidi", "rtlGutter", "docGrid", "printerSettings", "sectPrChange"];
      setChild(sect, "pgSz", { w: 11906, h: 16838 }, SECT_ORDER);
      const old = wkid(sect, "pgMar");
      const m = Math.round(o.marginCm * TW_CM);
      setChild(sect, "pgMar", { top: m, right: m, bottom: m, left: m, header: old ? wattr(old, "header") || 340 : 340, footer: old ? wattr(old, "footer") || 340 : 340, gutter: 0 }, SECT_ORDER);
      D.page.w = 11906 / 15; D.page.h = 16838 / 15; D.page.ml = D.page.mr = m / 15;
    }
  }
  // 6) canh đáp án
  if (o.align) st.aligned = alignAnswers(D, pageEl, { indentTw: o.renumber ? L : null });
  for (const p of wkids(body, "p")) mergeRuns(p);
  return st;
}

// ------------------------------------------------------------ tài liệu mới
const NEW_NS = `xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}"`;
function xmlEsc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
const Q_IND = 992; // 1,75 cm
function wr(text, { b, i, color, sz } = {}) {
  const pr = (b ? "<w:b/><w:bCs/>" : "") + (i ? "<w:i/><w:iCs/>" : "") + (color ? `<w:color w:val="${color}"/>` : "") + (sz ? `<w:sz w:val="${sz * 2}"/><w:szCs w:val="${sz * 2}"/>` : "");
  if (text === "\t") return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:tab/></w:r>`;
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}
function wp(inner, { jc, ind, tabs, before } = {}) {
  let ppr = "";
  if (tabs) ppr += "<w:tabs>" + tabs.map((t) => `<w:tab w:val="left" w:pos="${Math.round(t)}"/>`).join("") + "</w:tabs>";
  if (before) ppr += `<w:spacing w:before="${before}"/>`;
  if (ind) ppr += `<w:ind ${Object.entries(ind).map(([k, v]) => `w:${k}="${Math.round(v)}"`).join(" ")}/>`;
  if (jc) ppr += `<w:jc w:val="${jc}"/>`;
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${inner}</w:p>`;
}
function wq(n, content) { return wp(wr(`Câu ${n}:`, { b: true, color: "0000FF" }) + wr("\t") + content, { ind: { left: Q_IND, hanging: Q_IND }, tabs: [Q_IND], before: 60, jc: "both" }); }
function wopts4(list, contentTw) {
  const col = (contentTw - Q_IND) / 4;
  return wp(list.map((x, i) => (i ? wr("\t") : "") + wr(`${"ABCD"[i]}.`, { b: true, color: "0000FF" }) + wr(" ") + x).join(""), { ind: { left: Q_IND }, tabs: [1, 2, 3].map((k) => Q_IND + k * col) });
}
function eqx(latex) { return latexToOmml(latex); }

function newDocumentXml(kind) {
  const margin = 2 * TW_CM, W = 11906, contentTw = W - 2 * margin;
  let body = "";
  if (kind === "exam") {
    const cell = (inner, w) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
    const half = Math.round(contentTw / 2);
    body += `<w:tbl><w:tblPr><w:tblW w:w="${contentTw}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${half}"/><w:gridCol w:w="${contentTw - half}"/></w:tblGrid><w:tr>` +
      cell(wp(wr("SỞ GD&ĐT ………………"), { jc: "center" }) + wp(wr("TRƯỜNG THPT ………………", { b: true }), { jc: "center" }), half) +
      cell(wp(wr("ĐỀ KIỂM TRA ………………", { b: true }), { jc: "center" }) + wp(wr("Môn: Toán – Lớp …"), { jc: "center" }) + wp(wr("Thời gian làm bài: 90 phút, không kể thời gian phát đề", { i: true }), { jc: "center" }), contentTw - half) +
      `</w:tr></w:tbl>`;
    body += wp(wr("Họ và tên thí sinh: ………………………………………… Số báo danh: ……………"), { before: 120 });
    body += wp(wr("PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn. ", { b: true }) + wr("Thí sinh trả lời từ câu 1 đến câu … Mỗi câu hỏi thí sinh chỉ chọn một phương án."), { before: 120, jc: "both" });
    body += wq(1, wr("Tập xác định của hàm số ") + eqx("y=\\sqrt{x-1}") + wr(" là"));
    body += wopts4([eqx("\\left[1;+\\infty\\right)"), eqx("\\left(1;+\\infty\\right)"), eqx("\\mathbb{R}"), eqx("\\left(-\\infty;1\\right]")], contentTw);
    body += wq(2, wr("Nội dung câu hỏi…"));
    body += wopts4([wr("…"), wr("…"), wr("…"), wr("…")], contentTw);
    body += wp(wr("PHẦN II. Câu trắc nghiệm đúng sai. ", { b: true }) + wr("Thí sinh trả lời từ câu 1 đến câu … Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai."), { before: 120, jc: "both" });
    body += wq(1, wr("Cho hàm số ") + eqx("f\\left(x\\right)=x^{2}-2x") + wr("."));
    for (const [l, c] of [["a", "Hàm số có đạo hàm "], ["b", "…"], ["c", "…"], ["d", "…"]])
      body += wp(wr(`${l})`, { b: true }) + wr(" " + c) + (l === "a" ? eqx("f'\\left(x\\right)=2x-2") + wr(".") : ""), { ind: { left: Q_IND } });
    body += wp(wr("PHẦN III. Câu trắc nghiệm trả lời ngắn. ", { b: true }) + wr("Thí sinh trả lời từ câu 1 đến câu …"), { before: 120, jc: "both" });
    body += wq(1, wr("Nội dung câu hỏi…"));
    body += wp(wr("------ HẾT ------", { b: true }), { jc: "center", before: 240 });
  } else {
    body += wp("");
  }
  body += `<w:sectPr><w:pgSz w:w="${W}" w:h="16838"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="567" w:footer="567" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NEW_NS}><w:body>${body}</w:body></w:document>`;
}

async function newDocumentBlob(kind) {
  const z = new JSZip();
  z.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`);
  z.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`);
  z.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>`);
  z.file("word/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tblBorders></w:tblPr></w:style></w:styles>`);
  z.file("word/settings.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${NS_W}" xmlns:m="${NS_M}"><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><m:mathPr><m:mathFont m:val="Cambria Math"/><m:dispDef/><m:lMargin m:val="0"/><m:rMargin m:val="0"/><m:defJc m:val="centerGroup"/><m:wrapIndent m:val="1440"/><m:intLim m:val="subSup"/><m:naryLim m:val="undOvr"/></m:mathPr></w:settings>`);
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  z.file("docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title></dc:title><dc:creator>MathDoc</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
  z.file("docProps/app.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>MathDoc</Application></Properties>`);
  z.file("word/document.xml", newDocumentXml(kind));
  const blob = await z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  return new File([blob], kind === "exam" ? "De-kiem-tra-moi.docx" : "Tai-lieu-moi.docx", { type: blob.type });
}

// ------------------------------------------------------------ HTML cho câu hỏi chèn nhanh (khi đang soạn)
function questionHtml(kind, n, page) {
  const px = (tw) => (tw / 15).toFixed(1);
  const contentTw = pxTw(page.w - page.ml - page.mr);
  const col = (contentTw - Q_IND) / 4;
  const lab = (t) => `<span style="font-weight:700;color:#0000ff">${t}</span>`;
  const tab = '<span class="tab" contenteditable="false">\t</span>';
  const qp = (inner) => `<p data-ppr='${JSON.stringify({ ind: { left: Q_IND, hanging: Q_IND }, tabs: [Q_IND], nonum: 1 })}' data-tabs="${px(Q_IND)}:l" data-hang="${px(Q_IND)}" style="margin-left:${px(Q_IND)}px;text-indent:-${px(Q_IND)}px;text-align:justify">${inner}</p>`;
  let h = qp(`${lab(`Câu ${n}:`)}${tab}<span class="ph-text">Nội dung câu hỏi</span>`);
  if (kind === "mc") {
    const stops = [1, 2, 3].map((k) => Q_IND + k * col);
    h += `<p data-ppr='${JSON.stringify({ ind: { left: Q_IND }, tabs: stops, nonum: 1 })}' data-tabs="${stops.map((s) => px(s) + ":l").join(",")}" style="margin-left:${px(Q_IND)}px">` +
      ["A", "B", "C", "D"].map((l, i) => (i ? tab : "") + lab(l + ".") + " …").join("") + "</p>";
  } else if (kind === "ds") {
    for (const l of "abcd") h += `<p data-ppr='${JSON.stringify({ ind: { left: Q_IND }, nonum: 1 })}' style="margin-left:${px(Q_IND)}px"><b>${l})</b> …</p>`;
  }
  return h;
}

;
const MT_TPL = {"pre": "BQEABwdEU01UNwABE1dpbkFsbEJhc2ljQ29kZVBhZ2VzABEFVGltZXMgTmV3IFJvbWFuABEDU3ltYm9sABEFQ291cmllciBOZXcAEQRNVCBFeHRyYQASAAghL0WPRC9BUPQQD0dfQVDyHx5BUPQVD0EA9EX0JfSPQl9BAPQQD0NfQQD0j0X0Kl9I9I9BAPQQD0D0j0F/SPQQD0EqX0RfRfRfRfRfQQ8MAQABAAECAgICAAIAAQEBAAMAAQAEAAA=", "hdr": "HAAAAAIADcPsAAAAAAAAAISMXgZdtoYADADJBg==", "compobj": "AQD+/wMKAAD/////A84CAAAAAADAAAAAAAAARhYAAABNYXRoVHlwZSA3LjAgRXF1YXRpb24ADAAAAE1hdGhUeXBlIEVGAA8AAABFcXVhdGlvbi5EU01UNAD0ObJxAAAAAAAAAAAAAAAA", "ole": "AQAAAggAAAAAAAAAAAAAAAAAAAA=", "objinfo": "AAADAAQA"};
// ↑ phần cố định lấy từ một công thức MathType 7 thật (font Times New Roman / Symbol / MT Extra)

// ============================================================ OMML -> MTEF v5 (dữ liệu MathType)
const b64bytes = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const MTW_TF = { MTEXTRA: 11, TEXT: 1, FUNCTION: 2, VARIABLE: 3, LCGREEK: 4, UCGREEK: 5, SYMBOL: 6, VECTOR: 7, NUMBER: 8, EXPAND: 22, SPACE: 24 };
const MTW_SPACE = { " ": 0xEF01, " ": 0xEF02, " ": 0xEF03, " ": 0xEF04, " ": 0xEF05, " ": 0xEF04 };
const MTW_FENCE_CODE = { "|": [0xEC07, 0xEC08], "‖": [0xEC09, 0xEC0A] };
const MTW_EMBELL = { "̇": 2, "̈": 3, "⃛": 4, "̃": 8, "̂": 9, "⃗": 11, "⃖": 12, "⃡": 13, "⃑": 14, "⃐": 15, "̅": 17, "̑": 19 };
const MTW_PUNCT = ",.;:()[]{}|/!?'\"";

function ommlToMtef(oMath) {
  const out = [];
  const u8 = (v) => out.push(v & 0xff);
  const u16 = (v) => { out.push(v & 0xff, (v >> 8) & 0xff); };
  const nullLine = () => { u8(1); u8(1); };
  const charRec = (code, tf, opts = 0, embells = []) => {
    u8(2); u8(opts | (embells.length ? 1 : 0)); u8(tf + 128); u16(code);
    if (embells.length) { for (const e of embells) { u8(6); u8(0); u8(e); } u8(0); }
  };
  const tmplStart = (sel, v) => {
    u8(3); u8(0); u8(sel);
    if (v < 128) u8(v); else { u8((v & 0x7f) | 0x80); u8(v >> 7); }
    u8(0);
  };
  const hasContent = (el) => !!el && kids(el).some((k) => !k.localName.endsWith("Pr") && (k.localName !== "r" || runInfo(k).text !== ""));
  const line = (el) => { if (!hasContent(el)) { nullLine(); return; } u8(1); u8(0); objs(el); u8(0); };
  const lineOf = (nodes) => { u8(1); u8(0); for (const n of nodes) obj(n); u8(0); };

  function runChars(r, pendingEmbell) {
    const info = runInfo(r);
    const text = info.text;
    if (!text) return;
    const upWord = (info.sty === "p" || info.sty === "b") && /^\p{L}{2,}$/u.test(text);
    let first = true;
    const chars = [...text];
    chars.forEach((ch, idx) => {
      const code = ch.codePointAt(0);
      const emb = pendingEmbell && idx === chars.length - 1 ? pendingEmbell : [];
      if (ch === " " || (ch === " " && !info.nor)) return;
      if (info.nor) { charRec(ch === "-" && [...mathMinus(text, true)][idx] === "\u2212" ? 0x2212 : code, MTW_TF.TEXT, 0, emb); return; }
      if (MTW_SPACE[ch]) { charRec(MTW_SPACE[ch], MTW_TF.SPACE); return; }
      let tf;
      if ("ℝℕℤℚℂℙ".includes(ch)) { charRec(code, MTW_TF.MTEXTRA, 0, emb); return; }
      if (/\p{L}/u.test(ch)) {
        if (upWord) { tf = MTW_TF.FUNCTION; charRec(code, tf, first ? 0x02 : 0, emb); first = false; return; }
        if (/[α-ωϑϕϵ]/.test(ch)) tf = MTW_TF.LCGREEK;
        else if (/[Α-Ω]/.test(ch)) tf = MTW_TF.UCGREEK;
        else if (info.sty === "b" || info.sty === "bi") tf = MTW_TF.VECTOR;
        else if (info.sty === "p") tf = MTW_TF.FUNCTION;
        else tf = MTW_TF.VARIABLE;
      } else if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(chars[idx + 1] || ""))) tf = MTW_TF.NUMBER;
      else if (MTW_PUNCT.includes(ch)) tf = MTW_TF.FUNCTION;
      else tf = MTW_TF.SYMBOL;
      charRec(ch === "-" ? 0x2212 : code, tf, 0, emb);
    });
  }
  function objs(el) { for (const k of kids(el)) obj(k); }
  function sub(el, name) { return mkid(el, name); }
  function obj(n) {
    if (n.namespaceURI !== NS_M) return;
    const name = n.localName;
    if (name.endsWith("Pr")) return;
    switch (name) {
      case "r": runChars(n); return;
      case "e": case "box": case "oMath": case "fName": case "num": case "den": case "sub": case "sup": case "lim": case "deg": objs(n); return;
      case "f": {
        const t = mval(n, "fPr", "type", "bar");
        tmplStart(11, t === "skw" ? 2 : t === "lin" ? 6 : 0); line(sub(n, "num")); line(sub(n, "den")); u8(0); return;
      }
      case "rad": {
        const hide = onOff(mval(n, "radPr", "degHide")) || !hasContent(sub(n, "deg"));
        tmplStart(10, hide ? 0 : 1); line(sub(n, "e")); if (hide) nullLine(); else line(sub(n, "deg")); u8(0); return;
      }
      case "sSup": {
        const supEl = sub(n, "sup"), eEl = sub(n, "e");
        const supTxt = supEl ? kids(supEl).map((k) => (k.localName === "r" ? runInfo(k).text : "\u0000")).join("") : "";
        const ek = eEl ? kids(eEl).filter((k) => !k.localName.endsWith("Pr")) : [];
        const PR = { "′": 5, "'": 5, "″": 6, "''": 6, "‴": 18 };
        if (PR[supTxt] && ek.length === 1 && ek[0].localName === "r") { runChars(ek[0], [PR[supTxt]]); return; } // f′: dấu phẩy trên kiểu MathType
        objs(eEl); tmplStart(28, 0); nullLine(); line(supEl); u8(0); return;
      }
      case "sSub": objs(sub(n, "e")); tmplStart(27, 0); line(sub(n, "sub")); nullLine(); u8(0); return;
      case "sSubSup": objs(sub(n, "e")); tmplStart(29, 0); line(sub(n, "sub")); line(sub(n, "sup")); u8(0); return;
      case "sPre": tmplStart(29, 0); line(sub(n, "sub")); line(sub(n, "sup")); u8(0); objs(sub(n, "e")); return;
      case "d": {
        const beg = mval(n, "dPr", "begChr", "("), end = mval(n, "dPr", "endChr", ")"), sep = mval(n, "dPr", "sepChr", "|");
        const es = kids(n).filter((k) => k.localName === "e");
        const body = () => { u8(1); u8(0); es.forEach((e, i) => { if (i) charRec(sep.codePointAt(0), MTW_TF.SYMBOL); objs(e); }); u8(0); };
        const PAIRS = { "()": 1, "[]": 3, "{}": 2, "||": 4, "‖‖": 5, "⟨⟩": 0, "⌊⌋": 6, "⌈⌉": 7 };
        const pairOf = (c, left) => Object.keys(PAIRS).find((k) => (left ? k[0] : k[1]) === c);
        let sel = null, v = 0;
        if (beg && end && PAIRS[beg + end] !== undefined) { sel = PAIRS[beg + end]; v = 3; }
        else if (beg && !end && pairOf(beg, true)) { sel = PAIRS[pairOf(beg, true)]; v = 1; }
        else if (!beg && end && pairOf(end, false)) { sel = PAIRS[pairOf(end, false)]; v = 2; }
        if (sel === null) { // ngoặc lệch như [1; +∞): ghi ký tự thường
          if (beg) charRec(beg.codePointAt(0), MTW_TF.FUNCTION);
          es.forEach((e, i) => { if (i) charRec(sep.codePointAt(0), MTW_TF.SYMBOL); objs(e); });
          if (end) charRec(end.codePointAt(0), MTW_TF.FUNCTION);
          return;
        }
        tmplStart(sel, v); body();
        const fc = (c, i) => (MTW_FENCE_CODE[c] ? MTW_FENCE_CODE[c][i] : c.codePointAt(0));
        if (v & 1) charRec(fc(beg, 0), MTW_TF.EXPAND);
        if (v & 2) charRec(fc(end, 1), MTW_TF.EXPAND);
        u8(0); return;
      }
      case "nary": {
        const chr = mval(n, "naryPr", "chr", "∫");
        const INT = { "∫": 1, "∬": 2, "∭": 3, "∮": 4 };
        const OPS = { "∑": 16, "∏": 17, "∐": 18, "⋃": 19, "⋂": 20 };
        const lower = !onOff(mval(n, "naryPr", "subHide")) && hasContent(sub(n, "sub"));
        const upper = !onOff(mval(n, "naryPr", "supHide")) && hasContent(sub(n, "sup"));
        const isInt = chr in INT;
        const loc = mval(n, "naryPr", "limLoc", isInt ? "subSup" : "undOvr");
        let sel = isInt ? 15 : OPS[chr] || 16;
        let v = (isInt ? INT[chr] : 0) | (lower ? 0x10 : 0) | (upper ? 0x20 : 0) | (loc === "undOvr" ? 0x40 : 0);
        tmplStart(sel, v);
        line(sub(n, "e"));
        if (lower) line(sub(n, "sub")); else nullLine();
        if (upper) line(sub(n, "sup")); else nullLine();
        charRec(chr.codePointAt(0), MTW_TF.SYMBOL);
        u8(0); return;
      }
      case "func": objs(sub(n, "fName")); objs(sub(n, "e")); return;
      case "limLow": case "limUpp": {
        const low = name === "limLow";
        const e = sub(n, "e");
        // chữ "lim" thì ghi dạng hàm (chữ đứng)
        tmplStart(23, low ? 0x10 : 0x20);
        line(e);
        if (low) { line(sub(n, "lim")); nullLine(); } else { nullLine(); line(sub(n, "lim")); }
        u8(0); return;
      }
      case "acc": {
        const c = mval(n, "accPr", "chr", "̂");
        const e = sub(n, "e");
        const ek = kids(e).filter((k) => !k.localName.endsWith("Pr"));
        if (ek.length === 1 && ek[0].localName === "r" && [...runInfo(ek[0]).text].length === 1 && MTW_EMBELL[c] && c !== "⃗") {
          runChars(ek[0], [MTW_EMBELL[c]]); return;
        }
        const T = { "⃗": [31, 2], "⃖": [31, 1], "⃡": [31, 3], "̂": [33, 0], "̃": [32, 0], "̑": [34, 0], "⌢": [34, 0] };
        if (c === "̅" || c === "̄" || c === "¯") { tmplStart(13, 0); line(e); u8(0); return; }
        const t = T[c] || [33, 0];
        tmplStart(t[0], t[1]); line(e); charRec((T[c] ? c : "̂").codePointAt(0), MTW_TF.EXPAND); u8(0); return;
      }
      case "bar": tmplStart(mval(n, "barPr", "pos", "bot") === "top" ? 13 : 12, 0); line(sub(n, "e")); u8(0); return;
      case "groupChr": {
        const c = mval(n, "groupChrPr", "chr", "⏟");
        if (c === "⏟" || c === "⏞") { tmplStart(24, c === "⏞" ? 1 : 0); line(sub(n, "e")); nullLine(); u8(0); return; }
        objs(sub(n, "e")); return;
      }
      case "m": {
        const rows = kids(n).filter((k) => k.localName === "mr").map((mr) => kids(mr).filter((k) => k.localName === "e"));
        const ncol = Math.max(1, ...rows.map((r) => r.length));
        const jcs = [];
        for (const mc of kids(mkid(mkid(n, "mPr"), "mcs"))) { const cnt = +mval(mc, "mcPr", "count", "1") || 1; for (let i = 0; i < cnt; i++) jcs.push(mval(mc, "mcPr", "mcJc", "center")); }
        const ha = (j) => ({ left: 1, right: 3 }[j] || 2);
        if (ncol === 1) { // cột đơn -> khối xếp chồng (PILE) như MathType
          u8(4); u8(0); u8(ha(jcs[0])); u8(1);
          for (const r of rows) line(r[0]);
          u8(0); return;
        }
        u8(5); u8(0); u8(1); u8(ha(jcs[0])); u8(1); u8(rows.length); u8(ncol);
        for (let i = 0; i < Math.floor(((rows.length + 1) * 2 + 7) / 8); i++) u8(0);
        for (let i = 0; i < Math.floor(((ncol + 1) * 2 + 7) / 8); i++) u8(0);
        for (const r of rows) for (let c = 0; c < ncol; c++) { if (r[c]) line(r[c]); else nullLine(); }
        u8(0); return;
      }
      case "eqArr": {
        u8(4); u8(0); u8(4); u8(1);
        for (const e of kids(n).filter((k) => k.localName === "e")) {
          u8(1); u8(0);
          for (const k of kids(e)) { if (k.localName === "r" && runInfo(k).text === "&") continue; obj(k); }
          u8(0);
        }
        u8(0); return;
      }
      default: objs(n); return;
    }
  }
  // phần thân: FULL, LINE ..., END
  u8(0x0a); u8(1); u8(0); objs(oMath); u8(0); u8(0);
  const szEl = mathBaseSzEl(oMath);
  const pre = mtefPrefsWithSize(b64bytes(MT_TPL.pre), (szEl ? +szEl.getAttributeNS(NS_W, "val") / 2 : 0) || 13);
  const res = new Uint8Array(pre.length + out.length);
  res.set(pre, 0); res.set(out, pre.length);
  return res;
}

// Đặt cỡ "Full" trong EQN_PREFS của MathType (mặc định mẫu là 12pt) = cỡ công thức, ví dụ 13pt
function mtefPrefsWithSize(pre, pt) {
  let i = pre.indexOf(0x12); // bản ghi EQN_PREFS: 0x12, options, số cỡ, mảng nibble
  if (i < 0 || pre[i + 1] !== 0) return pre;
  const n = pre[i + 2], start = i + 3;
  const nib = [];
  let j = start, fs = 0;
  while (fs < n && j < pre.length) { for (const v of [pre[j] >> 4, pre[j] & 15]) { if (fs < n) { nib.push(v); if (v === 15) fs++; } } j++; }
  const sizes = []; let curS = [];
  for (const v of nib) { if (v === 15) { sizes.push(curS); curS = []; } else curS.push(v); }
  const num = String(Math.round(pt * 100) / 100);
  sizes[0] = [2, ...[...num].map((c) => (c === "." ? 10 : +c))]; // 2 = đơn vị point
  const flat = sizes.flatMap((a) => [...a, 15]);
  if (flat.length % 2) flat.push(0);
  const bytes = [];
  for (let k = 0; k < flat.length; k += 2) bytes.push((flat[k] << 4) | flat[k + 1]);
  const res = new Uint8Array(start + bytes.length + (pre.length - j));
  res.set(pre.subarray(0, start), 0); res.set(bytes, start); res.set(pre.subarray(j), start + bytes.length);
  return res;
}

// ============================================================ ghi file OLE (Compound File) cho đối tượng MathType
function buildMathTypeOle(mtef) {
  const hdr = b64bytes(MT_TPL.hdr);
  const eqn = new Uint8Array(hdr.length + mtef.length);
  eqn.set(hdr, 0); eqn.set(mtef, hdr.length);
  new DataView(eqn.buffer).setUint32(8, mtef.length, true); // cbObject
  const streams = [
    { name: "\x01Ole", data: b64bytes(MT_TPL.ole) },
    { name: "\x01CompObj", data: b64bytes(MT_TPL.compobj) },
    { name: "\x03ObjInfo", data: b64bytes(MT_TPL.objinfo) },
    { name: "Equation Native", data: eqn },
  ];
  return cfbWrite(streams, [0x03, 0xce, 0x02, 0x00, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46]); // CLSID Equation.DSMT4
}

function cfbWrite(streams, rootClsid) {
  const SS = 512, MSS = 64, CUT = 4096, FREE = 0xffffffff, EOC = 0xfffffffe, FATSECT = 0xfffffffd;
  // luồng nhỏ vào mini stream, luồng lớn vào sector thường
  const mini = [], big = [];
  for (const s of streams) (s.data.length < CUT ? mini : big).push(s);
  let miniLen = 0;
  for (const s of mini) { s.mstart = miniLen / MSS; miniLen += Math.ceil(s.data.length / MSS) * MSS || MSS; }
  const miniSecs = Math.ceil(miniLen / SS);
  const miniFatEntries = miniLen / MSS;
  const miniFatSecs = Math.ceil((miniFatEntries * 4) / SS) || 0;
  const dirEntries = streams.length + 1;
  const dirSecs = Math.ceil((dirEntries * 128) / SS);
  const bigSecs = big.map((s) => Math.ceil(s.data.length / SS) || 1);
  const dataSecs = dirSecs + miniFatSecs + miniSecs + bigSecs.reduce((a, b) => a + b, 0);
  let fatSecs = 1;
  while ((dataSecs + fatSecs) * 4 > fatSecs * SS) fatSecs++;
  if (fatSecs > 109) throw new Error("công thức quá lớn");
  const total = fatSecs + dataSecs;
  const fat = new Array(fatSecs * (SS / 4)).fill(FREE);
  let cur = 0;
  const alloc = (n) => { const start = cur; for (let i = 0; i < n; i++) fat[cur + i] = i === n - 1 ? EOC : cur + i + 1; cur += n; return start; };
  for (let i = 0; i < fatSecs; i++) fat[cur++] = FATSECT;
  const dirStart = alloc(dirSecs);
  const miniFatStart = miniFatSecs ? alloc(miniFatSecs) : EOC;
  const miniStart = miniSecs ? alloc(miniSecs) : EOC;
  big.forEach((s, i) => { s.start = alloc(bigSecs[i]); });
  const buf = new Uint8Array((total + 1) * SS);
  const dv = new DataView(buf.buffer);
  const secOff = (n) => (n + 1) * SS;
  // header
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].forEach((b, i) => (buf[i] = b));
  dv.setUint16(0x18, 0x3e, true); dv.setUint16(0x1a, 3, true); dv.setUint16(0x1c, 0xfffe, true);
  dv.setUint16(0x1e, 9, true); dv.setUint16(0x20, 6, true);
  dv.setUint32(0x2c, fatSecs, true); dv.setUint32(0x30, dirStart, true);
  dv.setUint32(0x38, CUT, true); dv.setUint32(0x3c, miniFatStart, true); dv.setUint32(0x40, miniFatSecs, true);
  dv.setUint32(0x44, EOC, true); dv.setUint32(0x48, 0, true);
  for (let i = 0; i < 109; i++) dv.setUint32(0x4c + i * 4, i < fatSecs ? i : FREE, true);
  // FAT
  fat.forEach((v, i) => dv.setUint32(secOff(Math.floor(i / (SS / 4))) + (i % (SS / 4)) * 4, v, true));
  // thư mục: gốc + các luồng xếp theo thứ tự CFB (độ dài tên, rồi chữ hoa)
  const order = streams.slice().sort((a, b) => a.name.length - b.name.length || (a.name.toUpperCase() < b.name.toUpperCase() ? -1 : 1));
  const idx = new Map(order.map((s, i) => [s, i + 1]));
  const writeEntry = (i, name, type, left, right, child, start, size, clsid) => {
    const o = secOff(dirStart) + i * 128; // thư mục nằm liên tiếp
    for (let k = 0; k < name.length; k++) dv.setUint16(o + k * 2, name.charCodeAt(k), true);
    dv.setUint16(o + 64, (name.length + 1) * 2, true);
    buf[o + 66] = type; buf[o + 67] = 1; // đen
    dv.setUint32(o + 68, left, true); dv.setUint32(o + 72, right, true); dv.setUint32(o + 76, child, true);
    if (clsid) clsid.forEach((b, k) => (buf[o + 80 + k] = b));
    dv.setUint32(o + 116, start, true); dv.setUint32(o + 120, size, true);
  };
  // cây nhị phân cân bằng theo thứ tự
  const build = (lo, hi) => { if (lo > hi) return null; const mid = (lo + hi) >> 1; return { i: mid, l: build(lo, mid - 1), r: build(mid + 1, hi) }; };
  const tree = build(0, order.length - 1);
  const links = new Map();
  (function walk(t) { if (!t) return; links.set(t.i, t); walk(t.l); walk(t.r); })(tree);
  writeEntry(0, "Root Entry", 5, FREE, FREE, tree ? idx.get(order[tree.i]) : FREE, miniSecs ? miniStart : EOC, miniLen, rootClsid);
  order.forEach((s, i) => {
    const t = links.get(i);
    const L = t.l ? t.l.i + 1 : FREE, R = t.r ? t.r.i + 1 : FREE;
    writeEntry(i + 1, s.name, 2, L, R, FREE, s.data.length < CUT ? s.mstart : s.start, s.data.length);
  });
  for (let i = dirEntries; i < dirSecs * (SS / 128); i++) { const o = secOff(dirStart) + i * 128; dv.setUint32(o + 68, FREE, true); dv.setUint32(o + 72, FREE, true); dv.setUint32(o + 76, FREE, true); }
  // mini FAT + mini stream
  if (miniFatSecs) {
    const mf = new Array(miniFatSecs * (SS / 4)).fill(FREE);
    for (const s of mini) { const n = Math.ceil(s.data.length / MSS) || 1; for (let k = 0; k < n; k++) mf[s.mstart + k] = k === n - 1 ? EOC : s.mstart + k + 1; }
    mf.forEach((v, i) => dv.setUint32(secOff(miniFatStart) + i * 4, v, true));
    for (const s of mini) buf.set(s.data, secOff(miniStart) + s.mstart * MSS);
  }
  for (const s of big) buf.set(s.data, secOff(s.start));
  return buf;
}

;
// ============================================================ LaTeX gói ex_test -> đề Word kiểu MathDoc
// Đọc file .tex soạn bằng ex_test (\begin{ex} … \choice … \loigiai …), dựng thành .docx:
// công thức Equation kiểu MathType (Times New Roman), đáp án A–D xếp 4/2/1 cột, đúng/sai, trả lời ngắn,
// tự luận, bảng, hình TikZ / \includegraphics (vẽ bằng pdflatex của máy qua app MathDoc trên Mac),
// cuối đề có bảng đáp án và lời giải chi tiết.
const TEX = (() => {
  // ---------------------------------------------------------- đọc cú pháp
  function stripComments(s) {
    return s.split("\n").map((l) => {
      for (let i = 0; i < l.length; i++) {
        if (l[i] === "\\") { i++; continue; }
        if (l[i] === "%") return l.slice(0, i) + (i === 0 ? "\u0000" : "");
      }
      return l;
    }).filter((l) => l !== "\u0000").join("\n"); // dòng chỉ có chú thích: bỏ hẳn (không tạo dòng trống giả)
  }
  function group(s, i) { // s[i] === "{"  ->  [nội dung, vị trí sau "}"]
    let d = 0;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (c === "\\") { j++; continue; }
      if (c === "{") d++;
      else if (c === "}" && --d === 0) return [s.slice(i + 1, j), j + 1];
    }
    return [s.slice(i + 1), s.length];
  }
  function skipWs(s, i, allowPar) {
    while (i < s.length && /\s/.test(s[i])) {
      if (!allowPar && s[i] === "\n" && /^\n[ \t]*\n/.test(s.slice(i))) break;
      i++;
    }
    return i;
  }
  function opt(s, i) { // [ ... ] tuỳ chọn (cho phép {} lồng)
    const k = skipWs(s, i);
    if (s[k] !== "[") return [null, i];
    let d = 0;
    for (let j = k; j < s.length; j++) {
      const c = s[j];
      if (c === "\\") { j++; continue; }
      if (c === "{") d++; else if (c === "}") d--;
      else if (c === "]" && d === 0) return [s.slice(k + 1, j), j + 1];
    }
    return [null, i];
  }
  // n đối số {…} liên tiếp (bỏ khoảng trắng, xuống dòng giữa các đối số)
  function args(s, i, n) {
    const out = [];
    for (let k = 0; k < n; k++) {
      const j = skipWs(s, i, true);
      if (s[j] !== "{") { // đối số một kí tự / một lệnh
        if (j < s.length && s[j] !== "}") {
          const m = /^\\[a-zA-Z]+|^\\.|^./s.exec(s.slice(j));
          out.push(m[0]); i = j + m[0].length; continue;
        }
        break;
      }
      const [g, e] = group(s, j); out.push(g); i = e;
    }
    return [out, i];
  }
  // \begin{env} … \end{env} (có lồng cùng tên) -> [nội dung, vị trí sau \end{env}]
  function envBody(s, i, env) {
    const re = new RegExp(`\\\\(begin|end)\\s*\\{${env.replace(/\*/g, "\\*")}\\}`, "g");
    re.lastIndex = i;
    let d = 1, m;
    while ((m = re.exec(s))) {
      if (m[1] === "begin") d++;
      else if (--d === 0) return [s.slice(i, m.index), re.lastIndex];
    }
    return [s.slice(i), s.length];
  }
  // lệnh người dùng tự định nghĩa (\newcommand, \def) – thay thế trước khi đọc
  function collectMacros(src) {
    const M = {};
    const re = /\\(?:re)?newcommand\*?\s*\{?\\([a-zA-Z]+)\}?\s*(?:\[(\d)\])?\s*(?:\[[^\]]*\])?\s*\{/g;
    let m;
    while ((m = re.exec(src))) { const [body] = group(src, re.lastIndex - 1); M[m[1]] = { n: +(m[2] || 0), body }; }
    const re2 = /\\def\s*\\([a-zA-Z]+)\s*((?:#\d)*)\s*\{/g;
    while ((m = re2.exec(src))) { const [body] = group(src, re2.lastIndex - 1); M[m[1]] = { n: (m[2].match(/#/g) || []).length, body }; }
    const re3 = /\\DeclareMathOperator\*?\s*\{\\([a-zA-Z]+)\}\s*\{([^{}]*)\}/g;
    while ((m = re3.exec(src))) M[m[1]] = { n: 0, body: `\\operatorname{${m[2]}}` };
    return M;
  }
  const KEEP = new Set(["choice", "choiceTF", "True", "loigiai", "shortans", "immini", "heva", "hoac"]);
  function expandMacros(s, M) {
    const names = Object.keys(M).filter((k) => !KEEP.has(k));
    if (!names.length) return s;
    const re = new RegExp(`\\\\(${names.join("|")})(?![a-zA-Z])`, "g");
    for (let pass = 0; pass < 8; pass++) {
      let changed = false, out = "", last = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(s))) {
        const def = M[m[1]];
        const [a, e] = args(s, re.lastIndex, def.n);
        let body = def.body;
        a.forEach((x, k) => { body = body.split("#" + (k + 1)).join(x); });
        const before = s.slice(last, m.index);
        // \large\TenLop -> \large{}LỚP… (không dính thành tên lệnh \largeL)
        out += before + (/\\[a-zA-Z]+$/.test(out + before) && /^[a-zA-Z]/.test(body) ? "{}" : "") + (def.n === 0 && /^[a-zA-Z]/.test(s[e] || "") ? body + " " : body);
        last = e; re.lastIndex = e; changed = true;
      }
      s = out + s.slice(last);
      if (!changed) break;
    }
    return s;
  }

  // ---------------------------------------------------------- công thức: macro Việt Nam -> LaTeX MathDoc hiểu
  function mathPrep(t) {
    const rep = (name, f) => {
      let i;
      while ((i = t.search(new RegExp(`\\\\${name}(?![a-zA-Z])`))) >= 0) {
        let [o, j] = opt(t, i + name.length + 1);
        const [a, e] = args(t, j, 1);
        t = t.slice(0, i) + f(a[0] || "") + t.slice(e);
      }
    };
    const rows = (x) => x.replace(/(^|\\\\)\s*&/g, "$1").replace(/&/g, ""); // & căn lề trong \heva: bỏ
    rep("heva", (x) => `\\left\\{\\begin{array}{l}${rows(x)}\\end{array}\\right.`);
    rep("hoac", (x) => `\\left[\\begin{array}{l}${rows(x)}\\end{array}\\right.`);
    return t.replace(/\\(?:no)?limits(?![a-zA-Z])/g, "").replace(/\\mathop\s*\{\s*(\\[a-zA-Z]+)\s*\}/g, "$1")
      .replace(/\\(?:dis)?playstyle\b|\\textstyle\b/g, "").replace(/\\(?:big|Big|bigg|Bigg)[lr]?(?=[|.\\()[\]])/g, "")
      .replace(/(\d)\{,\}(?=\d)/g, "$1,").replace(/\\tfrac/g, "\\dfrac").replace(/\\R(?![a-zA-Z])/g, "\\mathbb{R}");
  }

  // ---------------------------------------------------------- văn bản LaTeX -> khối (đoạn, hình, bảng, công thức riêng dòng)
  // một đoạn: { t:"p", items:[{s, b, i, u} | {m: tex}], align? }
  function blocks(src) {
    const out = [];
    let cur = null;
    const para = (align) => { cur = { t: "p", items: [], align }; out.push(cur); return cur; };
    const brk = () => { cur = null; };
    const text = (s, st) => {
      if (!s) return;
      if (!cur) { if (!s.trim()) return; para(st.align); }
      const last = cur.items[cur.items.length - 1];
      if (last && last.s !== undefined && last.b === st.b && last.i === st.i && last.u === st.u && last.x === st.x) last.s += s;
      else cur.items.push({ s, b: st.b, i: st.i, u: st.u, x: st.x });
    };
    const field = (f, st) => { if (!cur) para(st.align); cur.items.push({ f, b: st.b, i: st.i }); };
    const math = (m, st) => { if (!cur) para(st.align); cur.items.push({ m }); };
    const block = (b) => { brk(); out.push(b); };
    const IGN0 = /^(noindent|centering|par|medskip|smallskip|bigskip|newpage|clearpage|pagebreak|newline|indent|raggedright|raggedleft|hfill|vfill|allowdisplaybreaks|selectfont|normalsize|small|footnotesize|large|Large|LARGE|huge|Huge|tiny|scriptsize|maketitle|tableofcontents|break|linebreak|nopagebreak|hline|centerline|displaystyle)$/;
    const IGN1 = /^(vspace\*?|hspace\*?|label|setlength|addtolength|setcounter|addtocounter|pagestyle|thispagestyle|color|fontsize|ref|cite|vskip|hskip|phantom|hphantom|vphantom|marginpar|footnote|index|input|include)$/;
    function walk(s, st) {
      let i = 0;
      while (i < s.length) {
        const c = s[i];
        if (c === "$") {
          const dbl = s[i + 1] === "$";
          const close = dbl ? s.indexOf("$$", i + 2) : (() => { for (let j = i + 1; j < s.length; j++) { if (s[j] === "\\") { j++; continue; } if (s[j] === "$") return j; } return -1; })();
          const e = close < 0 ? s.length : close;
          const tex = s.slice(i + (dbl ? 2 : 1), e);
          if (dbl) block({ t: "dm", m: tex }); else math(tex, st);
          i = e + (dbl ? 2 : 1); continue;
        }
        if (c === "\\") {
          const nx = s[i + 1];
          if (nx === "(" || nx === "[") {
            const end = s.indexOf(nx === "(" ? "\\)" : "\\]", i + 2);
            const e = end < 0 ? s.length : end;
            if (nx === "[") block({ t: "dm", m: s.slice(i + 2, e) }); else math(s.slice(i + 2, e), st);
            i = e + 2; continue;
          }
          if (nx === "\\") { const [, j] = opt(s, i + 2); brk(); i = j; continue; }
          if (nx && !/[a-zA-Z]/.test(nx)) { // \{ \} \% \& \$ \_ \# \, \; \  …
            const lit = { "{": "{", "}": "}", "%": "%", "&": "&", "$": "$", "_": "_", "#": "#", " ": " ", ",": "\u2009", ";": " ", "!": "", "-": "", "'": "", '"': "", "`": "" }[nx];
            text(lit !== undefined ? lit : nx, st); i += 2; continue;
          }
          const m = /^\\([a-zA-Z]+)\*?/.exec(s.slice(i));
          const name = m[1];
          let j = i + m[0].length;
          if (name === "begin") {
            const [[env], k] = args(s, j, 1);
            const [body, e] = envBody(s, k, env);
            env_(env, body, st);
            i = e; continue;
          }
          if (/^(textbf|bf|bfseries)$/.test(name) && name === "textbf") { const [[a], e] = args(s, j, 1); walk(a, { ...st, b: true }); i = e; continue; }
          if (/^(textit|emph|textsl)$/.test(name)) { const [[a], e] = args(s, j, 1); walk(a, { ...st, i: true }); i = e; continue; }
          if (/^(underline|uline)$/.test(name)) { const [[a], e] = args(s, j, 1); walk(a, { ...st, u: true }); i = e; continue; }
          if (/^(fbox|framebox|boxed)$/.test(name)) { const [, k] = opt(s, j); const [[a], e] = args(s, k, 1); walk(a || "", { ...st, x: true }); i = e; continue; }
          if (/^(textup|textrm|textnormal|text|mbox|textsf|texttt|textmd|makebox)$/.test(name)) { let [, k] = opt(s, j); [, k] = opt(s, k); const [[a], e] = args(s, k, 1); walk(a || "", st); i = e; continue; }
          // số trang: trường của Word (tự cập nhật khi in)
          if (name === "thepage") { field("PAGE", st); i = j; continue; }
          if (name === "pageref") { const [[a], e] = args(s, j, 1); if (/lastpage/i.test(a || "")) field("NUMPAGES", st); else text("?", st); i = e; continue; }
          if (name === "dotfill") { text("………………………", st); i = j; continue; }
          if (name === "hrule" || name === "hrulefill") { block({ t: "hr" }); i = j; continue; }
          // lệnh chỉ dùng khi biên dịch LaTeX (gói ex_test / my_extest): bỏ qua
          if (/^(Opensolutionfile|Closesolutionfile)$/.test(name)) { const [, k] = opt(s, j); const [, k2] = args(s, k, 1); const [, e] = opt(s, k2); i = e; continue; }
          if (/^(printanswerkey|resetex|shipoutAnswer)$/.test(name)) { i = j; continue; }
          if (/^(section|subsection|subsubsection|paragraph|title|centerline)$/.test(name)) {
            const [, k] = opt(s, j); const [[a], e] = args(s, k, 1);
            brk(); walk(a || "", { ...st, b: true, align: name === "title" || name === "centerline" ? "center" : st.align }); brk(); i = e; continue;
          }
          if (name === "includegraphics") { const [o, k] = opt(s, j); const [[f], e] = args(s, k, 1); block({ t: "fig", src: `\\includegraphics[${o || "width=6cm"}]{${f}}`, img: true }); i = e; continue; }
          if (name === "immini" || name === "impicinpar" || name === "imminiR") { const [, k] = opt(s, j); const [[a, b], e] = args(s, k, 2); walk(a || "", st); brk(); walk(b || "", { ...st, align: "center" }); brk(); i = e; continue; }
          if (name === "item") { const [o, e] = opt(s, j); brk(); text((o != null ? o : "•") + " ", st); i = skipWs(s, e); continue; }
          if (/^(dots|ldots|cdots)$/.test(name)) { text("…", st); i = j; continue; }
          if (name === "quad" || name === "qquad") { text(name === "quad" ? "\u2003" : "\u2003\u2003", st); i = j; continue; }
          if (name === "textdegree") { text("°", st); i = j; continue; }
          if (name === "LaTeX" || name === "TeX") { text(name, st); i = j; continue; }
          if (name === "centering" || name === "raggedleft" || name === "raggedright") { brk(); st.align = name === "centering" ? "center" : name === "raggedleft" ? "right" : "left"; i = j; continue; }
          if (IGN0.test(name)) { if (name === "par" || name === "newline" || name === "linebreak") brk(); i = j; continue; }
          if (IGN1.test(name)) { const [, k] = opt(s, j); const [, e] = args(s, k, name === "setlength" || name === "addtolength" || name === "setcounter" || name === "addtocounter" ? 2 : 1); i = e; continue; }
          // lệnh lạ: lấy nội dung các đối số {…} theo sau (nếu có), bỏ tên lệnh
          let k = j; const [, k2] = opt(s, k); k = k2;
          let any = false;
          while (s[skipWs(s, k)] === "{") { const [g, e] = group(s, skipWs(s, k)); walk(g, st); k = e; any = true; }
          i = any ? k : j; continue;
        }
        if (c === "{") {
          let [g, e] = group(s, i);
          const sw = /^\s*\\(bf|bfseries|it|itshape|em|sl|underline)\b\s*/.exec(g);
          const ns = { ...st };
          if (sw) { if (/^bf/.test(sw[1])) ns.b = true; else if (sw[1] === "underline") ns.u = true; else ns.i = true; g = g.slice(sw[0].length); }
          walk(g, ns); i = e; continue;
        }
        if (c === "}") { i++; continue; }
        if (c === "\n") {
          if (/^\n[ \t]*\n/.test(s.slice(i))) { brk(); i = skipWs(s, i, true); continue; }
          text(" ", st); i++; continue;
        }
        if (c === "~") { text("\u00a0", st); i++; continue; }
        if (c === "&") { text(" ", st); i++; continue; }
        if (s.startsWith("---", i)) { text("—", st); i += 3; continue; }
        if (s.startsWith("--", i)) { text("–", st); i += 2; continue; }
        if (s.startsWith("``", i)) { text("“", st); i += 2; continue; }
        if (s.startsWith("''", i)) { text("”", st); i += 2; continue; }
        let k = i + 1;
        while (k < s.length && !"$\\{}\n~&-`'".includes(s[k])) k++;
        text(s.slice(i, k), st); i = k;
      }
    }
    function env_(env, body, st) {
      const e = env.replace(/\*$/, "");
      if (e === "tikzpicture") { block({ t: "fig", src: `\\begin{tikzpicture}${body}\\end{tikzpicture}` }); return; }
      if (e === "center" || e === "flushleft" || e === "flushright") { brk(); walk(body, { ...st, align: e === "center" ? "center" : e === "flushright" ? "right" : "left" }); brk(); return; }
      if (e === "tabular" || e === "tabularx" || e === "longtable" || e === "array") {
        let b = body;
        if (e === "tabularx") { const [, k] = args(b, 0, 1); b = b.slice(k); }
        const [[spec], k] = args(b, 0, 1); b = b.slice(k);
        const rows = splitRows(b).map((r) => splitCells(r).map((cell) => blocks(cell)));
        block({ t: "table", rows, spec: spec || "", align: st.align });
        return;
      }
      if (e === "itemchoice") {
        splitItems(body.replace(/\\itemch(?![a-zA-Z])/g, "\\item")).forEach((it, n) => { brk(); text("abcdefghij"[n] + ") ", { ...st, b: true }); walk(it.body, st); brk(); });
        return;
      }
      if (e === "minipage") { // hai khung minipage liền nhau -> các cột của một bảng không viền
        const [, k0] = opt(body, 0); const [[wd], k] = args(body, k0, 1);
        const m = /([\d.]+)\s*\\(?:line|text|column)width/.exec(wd || ""); const cm = /([\d.]+)\s*cm/.exec(wd || "");
        block({ t: "mini", w: m ? +m[1] : cm ? +cm[1] / 17 : 0.5, blocks: blocks(body.slice(k)) });
        return;
      }
      if (e === "itemize" || e === "enumerate") {
        const [o, k] = opt(body, 0);
        const items = splitItems(body.slice(k));
        items.forEach((it, n) => {
          const lab = it.label != null ? it.label : e === "itemize" ? "•" : labelOf(o, n);
          brk(); text(lab + " ", st); walk(it.body, st); brk();
        });
        return;
      }
      if (/^(equation|align|gather|multline|eqnarray|displaymath)$/.test(e)) { block({ t: "dm", m: e === "align" || e === "eqnarray" ? `\\begin{aligned}${body}\\end{aligned}` : body }); return; }
      if (e === "figure" || e === "multicols" || e === "adjustwidth" || e === "enumEX") {
        let b = body; if (e === "multicols") { const [, k0] = opt(b, 0); const [, k] = args(b, k0, 1); b = b.slice(k); }
        walk(b, st); return;
      }
      walk(body, st);
    }
    walk(src, { b: false, i: false, u: false, x: false, align: null });
    // gộp các minipage liền nhau thành một khối nhiều cột
    for (let k = 0; k < out.length; k++) {
      if (out[k].t !== "mini") continue;
      let j = k; const cols = [];
      while (j < out.length && out[j].t === "mini") { cols.push({ w: out[j].w, blocks: out[j].blocks }); j++; }
      out.splice(k, j - k, { t: "cols", cols });
    }
    // dọn khoảng trắng
    for (const b of out) if (b.t === "p") {
      b.items.forEach((it) => { if (it.s !== undefined) it.s = it.s.replace(/[ \t\r\n]+/g, " "); });
      const f = b.items[0], l = b.items[b.items.length - 1];
      if (f && f.s !== undefined) f.s = f.s.replace(/^ +/, "");
      if (l && l.s !== undefined) l.s = l.s.replace(/ +$/, "");
      b.items = b.items.filter((it) => it.m !== undefined || it.f || it.s);
    }
    return out.filter((b) => b.t !== "p" || b.items.some((it) => it.m !== undefined || it.f || (it.s && it.s.trim())));
  }
  function labelOf(o, n) {
    const f = (o || "").replace(/label\s*=\s*/, "");
    const a = "abcdefghijklmnopqrstuvwxyz"[n], A = a.toUpperCase(), d = String(n + 1);
    if (/\\alph\*|\(?a\)/.test(f)) return f.includes("\\alph*") ? f.replace("\\alph*", a) : f.replace("a", a);
    if (/\\Alph\*|A[).]/.test(f)) return f.includes("\\Alph*") ? f.replace("\\Alph*", A) : f.replace("A", A);
    if (/\\arabic\*|1[).]/.test(f)) return f.includes("\\arabic*") ? f.replace("\\arabic*", d) : f.replace("1", d);
    return d + ".";
  }
  function splitAtTop(s, test) { // tách ở cấp ngoài cùng (không trong {…} hay $…$)
    const out = []; let d = 0, last = 0, inM = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "\\") { const r = d === 0 && !inM ? test(s, i) : 0; if (r) { out.push(s.slice(last, i)); i += r - 1; last = i + 1; continue; } i++; continue; }
      if (c === "$") inM = !inM;
      else if (c === "{") d++; else if (c === "}") d--;
      else if (d === 0 && !inM) { const r = test(s, i); if (r) { out.push(s.slice(last, i)); i += r - 1; last = i + 1; } }
    }
    out.push(s.slice(last));
    return out;
  }
  function splitRows(b) {
    return splitAtTop(b, (s, i) => (s.startsWith("\\\\", i) ? 2 : 0))
      .map((r) => r.replace(/\\(hline|cline\s*\{[^}]*\}|toprule|midrule|bottomrule)/g, "").trim()).filter((r) => r.length);
  }
  function splitCells(r) { return splitAtTop(r, (s, i) => (s[i] === "&" && s[i - 1] !== "\\" ? 1 : 0)).map((c) => c.replace(/\\multicolumn\s*\{\d+\}\s*\{[^}]*\}/, "").trim()); }
  function splitItems(b) {
    const parts = splitAtTop(b, (s, i) => (/^\\item(?![a-zA-Z])/.test(s.slice(i, i + 6)) ? 5 : 0));
    return parts.slice(1).map((p) => { const [o, k] = opt(p, 0); return { label: o, body: p.slice(k) }; });
  }

  // ---------------------------------------------------------- câu hỏi ex / bt
  function findCmd(s, name) { // vị trí \name ở cấp ngoài cùng (không phải \nameXYZ)
    const re = new RegExp(`\\\\${name}(?![a-zA-Z])`, "g");
    let m;
    while ((m = re.exec(s))) {
      // bỏ qua nếu nằm trong {…}
      let d = 0;
      for (let k = 0; k < m.index; k++) { if (s[k] === "\\") { k++; continue; } if (s[k] === "{") d++; else if (s[k] === "}") d--; }
      if (d === 0) return m.index;
    }
    return -1;
  }
  function cut(s, name, n) { // lấy \name[opt]{a1}…{an} ra khỏi s
    const i = findCmd(s, name);
    if (i < 0) return null;
    const [o, j] = opt(s, i + name.length + 1);
    const [a, e] = args(s, j, n);
    return { opt: o, args: a, rest: s.slice(0, i) + "\n\n" + s.slice(e) };
  }
  function parseQuestion(body, isBt) {
    let s = body.replace(/^\s*\[[^\]]*\]/, ""); // \begin{ex}[tiêu đề]
    const q = { type: isBt ? "essay" : null };
    // \immini{chữ + \choice…}{hình}: lấy phương án/lời giải trong phần chữ ra, hình đặt dưới đề bài
    const im = findCmd(s, "immini");
    if (im >= 0) {
      const [, j] = opt(s, im + 7);
      const [[A = "", B = ""], e] = args(s, j, 2);
      s = s.slice(0, im) + "\n\n" + A + "\n\n\\begin{center}" + B + "\\end{center}\n\n" + s.slice(e);
    }
    let r;
    if ((r = cut(s, "loigiai", 1))) { q.solution = r.args[0]; s = r.rest; }
    if ((r = cut(s, "choiceTF", 4))) {
      q.type = "tf"; s = r.rest;
      q.statements = r.args.map((a) => a.replace(/\\True\b\s*/g, "").trim());
      q.answers = r.args.map((a) => /\\True\b/.test(a));
    } else if ((r = cut(s, "choice", 4))) {
      q.type = "mc"; s = r.rest; q.cols = r.opt && /^\s*[124]\s*$/.test(r.opt) ? +r.opt : 0;
      q.options = r.args.map((a) => a.replace(/\\True\b\s*/g, "").trim());
      const k = r.args.findIndex((a) => /\\True\b/.test(a));
      q.answer = k >= 0 ? "ABCD"[k] : "";
    }
    if ((r = cut(s, "shortans", 1))) { q.type = q.type || "short"; q.answer = (r.args[0] || "").replace(/\$/g, "").trim(); s = r.rest; }
    if (!q.type) q.type = "essay";
    q.stem = s.trim();
    return q;
  }
  // \input{…} / \include{…}: ghép nội dung các file con (đọc bằng opts.readFile, đường dẫn tương đối với file chính)
  async function resolveInputs(src, opts, warnings, depth = 0) {
    src = stripComments(src.replace(/\r\n?/g, "\n"));
    const re = /\\(input|include|subfile)\s*\{([^}]+)\}/g;
    let out = "", last = 0, m;
    while ((m = re.exec(src))) {
      out += src.slice(last, m.index); last = re.lastIndex;
      let p = m[2].trim(); if (!/\.[a-z]{1,4}$/i.test(p)) p += ".tex";
      let txt = null;
      if (opts.readFile && depth < 8) { try { txt = await opts.readFile(p); } catch (_) { txt = null; } }
      if (txt == null) { warnings.push(`Không đọc được file \\${m[1]}{${m[2]}}` + (opts.readFile ? "" : " — mở file .tex bằng app MathDoc trên Mac để đọc được các file con")); continue; }
      out += "\n" + (await resolveInputs(txt, opts, warnings, depth + 1)) + "\n";
    }
    return out + src.slice(last);
  }
  // .sty cục bộ (\usepackage{templates/my_extest}): lấy các dòng thư viện TikZ để vẽ hình giống bản LaTeX
  async function localStyPreamble(preamble, opts) {
    if (!opts.readFile) return "";
    let extra = "";
    for (const m of preamble.matchAll(/\\usepackage\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g)) {
      for (const name of m[1].split(",").map((x) => x.trim())) {
        let t = null;
        try { t = await opts.readFile(name.endsWith(".sty") ? name : name + ".sty"); } catch (_) {}
        if (t) extra += "\n" + (stripComments(t).match(/^\s*\\(usetikzlibrary|usepgfplotslibrary|tikzset|pgfplotsset)\b.*$/gm) || []).join("\n");
      }
    }
    return extra;
  }
  // thân tài liệu -> dãy phần tử { kind:"q", q } | { kind:"text", src }
  function parseDoc(tex) {
    let src = stripComments(tex.replace(/\r\n?/g, "\n"));
    const macros = collectMacros(src);
    const b0 = src.search(/\\begin\s*\{document\}/), b1 = src.search(/\\end\s*\{document\}/);
    const preamble = b0 >= 0 ? src.slice(0, b0) : "";
    let body = b0 >= 0 ? src.slice(src.indexOf("}", b0) + 1, b1 >= 0 ? b1 : undefined) : src;
    body = expandMacros(body, macros);
    const items = [];
    const re = /\\begin\s*\{(ex|bt|vd|ex\*)\}/g;
    let last = 0, m;
    while ((m = re.exec(body))) {
      if (m.index > last) items.push({ kind: "text", src: body.slice(last, m.index) });
      const [inner, e] = envBody(body, re.lastIndex, m[1]);
      items.push({ kind: "q", q: parseQuestion(inner, m[1] === "bt") });
      last = e; re.lastIndex = e;
    }
    if (last < body.length) items.push({ kind: "text", src: body.slice(last) });
    return { items, preamble, macros, body };
  }

  // ---------------------------------------------------------- tài liệu Word
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const BLUE = "0000FF";
  function run(text, o = {}) {
    const pr = (o.b ? "<w:b/><w:bCs/>" : "") + (o.i ? "<w:i/><w:iCs/>" : "") + (o.color ? `<w:color w:val="${o.color}"/>` : "") + (o.x ? '<w:bdr w:val="single" w:sz="6" w:space="1" w:color="000000"/>' : "") + (o.u ? '<w:u w:val="single"/>' : "");
    const rpr = pr ? `<w:rPr>${pr}</w:rPr>` : "";
    if (text === "\t") return `<w:r>${rpr}<w:tab/></w:r>`;
    return `<w:r>${rpr}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  }
  function para(inner, o = {}) {
    let ppr = "";
    if (o.keepNext) ppr += "<w:keepNext/>";
    if (o.tabs) ppr += "<w:tabs>" + o.tabs.map((t) => `<w:tab w:val="left" w:pos="${Math.round(t)}"/>`).join("") + "</w:tabs>";
    if (o.before || o.after) ppr += `<w:spacing${o.before ? ` w:before="${o.before}"` : ""}${o.after ? ` w:after="${o.after}"` : ""}/>`;
    if (o.ind) ppr += `<w:ind ${Object.entries(o.ind).map(([k, v]) => `w:${k}="${Math.round(v)}"`).join(" ")}/>`;
    if (o.jc) ppr += `<w:jc w:val="${o.jc}"/>`;
    return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${inner}</w:p>`;
  }

  async function toDocx(tex, opts = {}) {
    const fs = opts.fontSize || 13;
    const warnings = [];
    tex = await resolveInputs(tex, opts, warnings);
    const { items, preamble, macros } = parseDoc(tex);
    const styPre = await localStyPreamble(preamble, opts);
    // chế độ của gói ex_test/my_extest: [dethi] không đáp án, [dapan] chỉ bảng đáp án, [loigiai] có lời giải
    const mode = (/\\usepackage\s*\[([^\]]*)\]\s*\{[^}]*ex_?test[^}]*\}/i.exec(preamble) || [])[1] || "";
    const keyOn = opts.answerKey !== undefined ? opts.answerKey !== false : !/\bdethi\b/.test(mode);
    const solOn = keyOn && (opts.solutions !== undefined ? opts.solutions !== false : !/\bdapan\b/.test(mode));
    const W = 11906, margin = 2 * TW_CM, contentTw = W - 2 * margin, QI = Q_IND;

    // ---- công thức
    function mathXml(t) {
      const src = mathPrep(t.trim());
      if (!src) return "";
      try {
        let x = latexToOmml(src);
        const DEC = /(<m:t xml:space="preserve">[^<]*\d)<\/m:t><\/m:r><m:r>(?:(?!<\/m:r>).)*?<m:t xml:space="preserve">,<\/m:t><\/m:r><m:r>(?:(?!<\/m:r>).)*?<m:t xml:space="preserve">(\d)/;
        while (DEC.test(x)) x = x.replace(DEC, "$1,$2");
        return x;
      } catch (e) { warnings.push("Công thức lỗi: " + t); return run(t, { color: "FF0000" }); }
    }
    // ---- hình: gom hết rồi vẽ một lượt (qua app trên Mac)
    const figs = [];
    const figPre = styPre + "\n" + (preamble.match(/^\s*\\(usetikzlibrary|usepgfplotslibrary|tikzset|pgfplotsset|tkzSetUp\w*|newcommand|def|DeclareMathOperator)\b.*$/gm) || []).join("\n") +
      "\n" + (preamble.match(/^\s*\\usepackage(\[[^\]]*\])?\{(tikz-3dplot|tkz-euclide|tkz-tab|pgfplots|tikz|tkz-base|tikz-cd|mathrsfs|xlop|esvect|tkz-linknodes)\}.*$/gm) || []).join("\n");
    function figRef(b, maxTw) {
      const f = { src: b.src, img: b.img, maxTw, n: figs.length + 1 };
      figs.push(f);
      return `\u0001FIG${f.n}\u0001`;
    }
    // ---- đoạn văn
    const fld = (f, it) => `<w:fldSimple w:instr=" ${f} "><w:r>${it.b || it.i ? `<w:rPr>${it.b ? "<w:b/>" : ""}${it.i ? "<w:i/>" : ""}</w:rPr>` : ""}<w:t>1</w:t></w:r></w:fldSimple>`;
    const inl = (b) => b.items.map((it) => (it.m !== undefined ? mathXml(it.m) : it.f ? fld(it.f, it) : run(it.s, it))).join("");
    function blocksXml(bs, o = {}) {
      let x = "";
      bs.forEach((b, k) => {
        const first = k === 0 && o.label;
        if (b.t === "p") {
          const dots = b.items.some((it) => it.s && it.s.includes("……"));
          const pr = { jc: b.align === "center" ? "center" : b.align === "right" ? "right" : dots ? "left" : "both", ind: o.indent ? { left: o.indent } : undefined, keepNext: o.keepNext };
          if (first) x += para(run(o.label, { b: true, color: o.labelColor || BLUE }) + (o.tab ? run("\t") : run(" ")) + inl(b), { ...pr, ind: o.hang ? { left: o.indent, hanging: o.indent } : pr.ind, tabs: o.tab ? [o.indent] : undefined, before: o.before });
          else x += para(inl(b), pr);
        } else if (b.t === "dm") {
          if (first) x += para(run(o.label, { b: true, color: o.labelColor || BLUE }), { ind: o.indent ? { left: o.indent, hanging: o.indent } : undefined, before: o.before });
          x += para(mathXml(b.m), { jc: "center" });
        } else if (b.t === "fig") {
          if (first) x += para(run(o.label, { b: true, color: o.labelColor || BLUE }), { ind: o.indent ? { left: o.indent, hanging: o.indent } : undefined, before: o.before, keepNext: true });
          x += para(figRef(b, contentTw - (o.indent || 0) - 200), { jc: "center", ind: o.indent ? { left: o.indent } : undefined, before: 60, after: 60 });
        } else if (b.t === "hr") {
          x += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr><w:spacing w:after="60"/></w:pPr></w:p>';
        } else if (b.t === "cols") {
          const width = contentTw - (o.indent || 0), tot = b.cols.reduce((a, c) => a + c.w, 0) || 1;
          const ws = b.cols.map((c) => Math.round((width * c.w) / Math.max(tot, 1)));
          x += `<w:tbl><w:tblPr><w:tblW w:w="${ws.reduce((a, v) => a + v, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${ws.map((v) => `<w:gridCol w:w="${v}"/>`).join("")}</w:tblGrid><w:tr>` +
            b.cols.map((c, ci) => `<w:tc><w:tcPr><w:tcW w:w="${ws[ci]}" w:type="dxa"/></w:tcPr>${blocksXml(c.blocks) || para("")}</w:tc>`).join("") + "</w:tr></w:tbl>";
        } else if (b.t === "table") {
          if (first) x += para(run(o.label, { b: true, color: o.labelColor || BLUE }), { ind: o.indent ? { left: o.indent, hanging: o.indent } : undefined, before: o.before });
          x += tableXml(b, contentTw - (o.indent || 0), o.indent || 0);
        }
      });
      if (!bs.length && o.label) x += para(run(o.label, { b: true, color: o.labelColor || BLUE }), { ind: o.indent ? { left: o.indent, hanging: o.indent } : undefined, before: o.before });
      return x;
    }
    const BORDER = "<w:tblBorders>" + ["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join("") + "</w:tblBorders>";
    function tableXml(b, width, indent) {
      const ncol = Math.max(1, ...b.rows.map((r) => r.length));
      const noBorder = !/\|/.test(b.spec);
      const w = Math.floor(width / ncol);
      const al = (b.spec.replace(/[|@{}\s]|p\{[^}]*\}|>\{[^}]*\}/g, "") || "").split("");
      return `<w:tbl><w:tblPr><w:tblW w:w="${w * ncol}" w:type="dxa"/>${indent ? `<w:tblInd w:w="${indent}" w:type="dxa"/>` : ""}${b.align === "center" || !indent ? '<w:jc w:val="center"/>' : ""}${noBorder ? "" : BORDER}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${Array(ncol).fill(`<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>` +
        b.rows.map((r) => `<w:tr>${Array.from({ length: ncol }, (_, c) => {
          const cell = r[c] || [];
          const jc = { l: "left", r: "right" }[al[c]] || "center";
          const inner = cell.map((cb) => (cb.t === "p" ? para(inl(cb), { jc }) : cb.t === "dm" ? para(mathXml(cb.m), { jc: "center" }) : cb.t === "fig" ? para(figRef(cb, w - 200), { jc: "center" }) : "")).join("") || para("");
          return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${inner}</w:tc>`;
        }).join("")}</w:tr>`).join("") + "</w:tbl>";
    }
    // ---- độ dài phương án (để xếp 4/2/1 cột)
    function visLen(src) {
      let n = 0;
      if (/\\includegraphics|tikzpicture/.test(src)) return 999;
      src.replace(/\$\$?([^$]+)\$\$?|([^$]+)/g, (a, t, p) => {
        if (p) n += [...p.replace(/\\[a-zA-Z]+\s*/g, "").replace(/[{}]/g, "")].length;
        else {
          let x = t;
          for (let k = 0; k < 5; k++) x = x.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, p1, q1) => (p1.length > q1.length ? p1 : q1));
          x = x.replace(/\\(left|right|mathbb|mathrm|text|displaystyle|,|;|!|quad)/g, "").replace(/\\[a-zA-Z]+/g, "x").replace(/[{}^_ ]/g, "");
          n += [...x].length * 1.15;
        }
        return "";
      });
      return n;
    }
    function figWidthTw(src) { const m = /width\s*=\s*([\d.]+)\s*(cm|mm|pt|in)/.exec(src); if (!m) return 0; return +m[1] * { cm: 567, mm: 56.7, pt: 20, in: 1440 }[m[2]]; }
    function optionsXml(q) {
      const list = q.options;
      const hasFig = list.some((o) => /\\includegraphics|tikzpicture/.test(o));
      const cap = (cols) => (contentTw - QI) / cols / (fs * 10.5) - 3;
      let cols = q.cols;
      if (!cols) {
        if (hasFig) { const wMax = Math.max(...list.map(figWidthTw)) || 3.6 * 567; cols = wMax + 500 <= (contentTw - QI) / 4 ? 4 : 2; }
        else { const L = Math.max(...list.map(visLen)); cols = L <= cap(4) ? 4 : L <= cap(2) ? 2 : 1; }
      }
      const col = (contentTw - QI) / cols;
      let x = "";
      for (let r = 0; r < list.length; r += cols) {
        const row = list.slice(r, r + cols);
        x += para(row.map((o, k) => {
          const bs = blocks(o);
          const body = bs.map((b) => (b.t === "p" ? inl(b) : b.t === "dm" ? mathXml(b.m) : b.t === "fig" ? figRef(b, col - 600) : "")).join(run(" "));
          return (k ? run("\t") : "") + run(`${"ABCD"[r + k]}.`, { b: true, color: BLUE }) + run(" ") + body;
        }).join(""), { ind: { left: QI }, tabs: Array.from({ length: cols - 1 }, (_, k) => QI + (k + 1) * col) });
      }
      return x;
    }

    // ---- dựng đề theo thứ tự trong file
    const ROMAN = ["I", "II", "III", "IV", "V", "VI"];
    const TITLE = {
      mc: ["Câu trắc nghiệm nhiều phương án lựa chọn. ", "Mỗi câu hỏi thí sinh chỉ chọn một phương án."],
      tf: ["Câu trắc nghiệm đúng sai. ", "Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai."],
      short: ["Câu trắc nghiệm trả lời ngắn. ", ""],
      essay: ["Tự luận.", ""],
    };
    const hasHeadings = items.some((it) => it.kind === "text" && /PH[ẦA]N\s+[IVX1-9]|Ph[ầa]n\s+[IVX1-9]|PART/i.test(it.src));
    const groups = []; // [{ title?, qs:[] }]
    let body = "", curType = null, partNo = 0, n = 0, curGroup = null;
    const qCount = items.filter((it) => it.kind === "q").length;
    for (const it of items) {
      if (it.kind === "text") {
        const bs = blocks(it.src);
        if (!bs.length) continue;
        const isHead = /PH[ẦA]N|Ph[ầa]n|PART|TRẮC NGHIỆM|TỰ LUẬN/i.test(it.src);
        if (isHead && qCount) { n = 0; curGroup = { title: bs.filter((b) => b.t === "p").map((b) => b.items.map((x) => x.s || "").join("")).join(" ").trim(), qs: [] }; groups.push(curGroup); }
        body += blocksXml(bs);
        continue;
      }
      const q = it.q;
      if (!hasHeadings && q.type !== curType) {
        partNo++; n = 0;
        const [t1, t2] = TITLE[q.type];
        body += para(run(`PHẦN ${ROMAN[partNo - 1] || partNo}. ${t1}`, { b: true }) + run(t2), { before: 160, jc: "both", keepNext: true });
        curGroup = { title: `PHẦN ${ROMAN[partNo - 1] || partNo}.`, qs: [] }; groups.push(curGroup);
      }
      if (!curGroup) { curGroup = { title: "", qs: [] }; groups.push(curGroup); }
      if (hasHeadings && curType && q.type !== curType && curGroup.qs.length && curGroup.qs[0].type !== q.type) n = 0;
      curType = q.type;
      n++;
      q.n = n; curGroup.qs.push(q);
      const stemBlocks = blocks(q.stem);
      const keep = stemBlocks.some((b) => b.t === "fig");
      body += blocksXml(stemBlocks, { label: `Câu ${n}:`, indent: QI, hang: true, tab: true, before: 60, keepNext: keep });
      if (q.type === "mc") body += optionsXml(q);
      if (q.type === "tf") q.statements.forEach((s0, k) => { body += blocksXml(blocks(s0), { label: `${"abcd"[k]})`, labelColor: "000000", indent: QI }); });
    }

    // ---- đáp án + lời giải
    const anyKey = groups.some((g) => g.qs.some((q) => q.answer || q.answers || q.solution));
    if (anyKey && keyOn) {
      body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      body += para(run("ĐÁP ÁN VÀ LỜI GIẢI", { b: true, color: BLUE }), { jc: "center", after: 120 });
      const table = (rows, first = 1500) => {
        const ncol = Math.max(...rows.map((r) => r.length)), w = Math.floor((contentTw - first) / Math.max(1, ncol - 1));
        const grid = [first, ...Array(ncol - 1).fill(w)];
        return `<w:tbl><w:tblPr><w:tblW w:w="${contentTw}" w:type="dxa"/><w:jc w:val="center"/>${BORDER}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid.map((g) => `<w:gridCol w:w="${g}"/>`).join("")}</w:tblGrid>` +
          rows.map((r, ri) => `<w:tr>${grid.map((g, ci) => `<w:tc><w:tcPr><w:tcW w:w="${g}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${para(r[ci] != null ? (ci === 0 || ri === 0 ? run(String(r[ci]), { b: true }) : inl(blocks(String(r[ci]))[0] || { items: [] })) : "", { jc: "center" })}</w:tc>`).join("")}</w:tr>`).join("") + "</w:tbl>" + para("");
      };
      const chunk = (a, k) => { const o = []; for (let i = 0; i < a.length; i += k) o.push(a.slice(i, i + k)); return o; };
      for (const g of groups) {
        const mc = g.qs.filter((q) => q.type === "mc"), tf = g.qs.filter((q) => q.type === "tf"), sh = g.qs.filter((q) => q.type === "short");
        if (!mc.length && !tf.length && !sh.length) continue;
        if (g.title) body += para(run(g.title.length > 60 ? g.title.slice(0, g.title.indexOf(".") + 1 || 60) : g.title, { b: true }), { before: 160, after: 60, keepNext: true });
        for (const c of chunk(mc, 10)) body += table([["Câu", ...c.map((q) => q.n)], ["Đáp án", ...c.map((q) => q.answer || "?")]]);
        if (tf.length) body += table([["Câu", "a)", "b)", "c)", "d)"], ...tf.map((q) => [`Câu ${q.n}`, ...q.answers.map((a) => (a ? "Đ" : "S"))])]);
        for (const c of chunk(sh, 6)) body += table([["Câu", ...c.map((q) => q.n)], ["Đáp án", ...c.map((q) => (q.answer ? `$${q.answer}$` : "?"))]]);
        mc.filter((q) => !q.answer).forEach((q) => warnings.push(`Câu ${q.n}: \\choice chưa đánh dấu \\True`));
      }
      if (solOn && groups.some((g) => g.qs.some((q) => q.solution && q.solution.trim()))) {
        body += para(run("LỜI GIẢI CHI TIẾT", { b: true, color: BLUE }), { jc: "center", before: 240, after: 120 });
        for (const g of groups) {
          const qs = g.qs.filter((q) => q.solution && q.solution.trim());
          if (!qs.length) continue;
          if (g.title && groups.length > 1) body += para(run(g.title.length > 60 ? g.title.slice(0, g.title.indexOf(".") + 1 || 60) : g.title, { b: true }), { before: 160, keepNext: true });
          for (const q of qs) body += blocksXml(blocks(q.solution), { label: `Câu ${q.n}.` + (q.type === "mc" && q.answer ? ` Chọn ${q.answer}.` : ""), before: 60 });
        }
      }
    }
    // ---- đầu trang / chân trang theo fancyhdr (\lfoot \cfoot \rfoot, \fancyfoot[L]{…}, tương tự head)
    const hf = { foot: {}, head: {} };
    const pe = expandMacros(preamble, macros);
    for (const m of pe.matchAll(/\\([lcr])(foot|head)\s*\{/g)) hf[m[2]][m[1]] = group(pe, m.index + m[0].length - 1)[0];
    for (const m of pe.matchAll(/\\fancy(foot|head)\s*\[([^\]]*)\]\s*\{/g)) { const g = group(pe, m.index + m[0].length - 1)[0]; for (const c of m[2].toLowerCase().replace(/[eo,\s]/g, "")) hf[m[1]][c] = g; }
    const ruleOf = (k, def) => { const m = new RegExp(`\\\\${k}rulewidth\\}?\\s*\\{\\s*([\\d.]+)`).exec(pe); return m ? parseFloat(m[1]) > 0 : def; };
    const fancy = /\\pagestyle\s*\{\s*fancy\s*\}/.test(pe);
    const hfParts = [];
    for (const kind of ["head", "foot"]) {
      const P = hf[kind];
      if (!fancy || (!P.l && !P.c && !P.r)) continue;
      const seg = (x) => (x ? blocks(x).filter((b) => b.t === "p").map(inl).join(run(" ")) : "");
      const rule = ruleOf(kind, kind === "head") ? `<w:pBdr><w:${kind === "foot" ? "top" : "bottom"} w:val="single" w:sz="4" w:space="1" w:color="000000"/></w:pBdr>` : "";
      const tag = kind === "foot" ? "ftr" : "hdr";
      hfParts.push({ kind, tag, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:${tag} xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}"><w:p><w:pPr>${rule}<w:tabs><w:tab w:val="center" w:pos="${Math.round(contentTw / 2)}"/><w:tab w:val="right" w:pos="${contentTw}"/></w:tabs></w:pPr>${seg(P.l)}${run("\t")}${seg(P.c)}${run("\t")}${seg(P.r)}</w:p></w:${tag}>` });
    }
    const hfRefs = hfParts.map((h) => `<w:${h.kind === "foot" ? "footer" : "header"}Reference w:type="default" r:id="rIdTex${h.tag}"/>`).join("");
    body += `<w:sectPr>${hfRefs}<w:pgSz w:w="${W}" w:h="16838"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="567" w:footer="567" w:gutter="0"/><w:cols w:space="720"/></w:sectPr>`;

    // ---- vẽ hình (pdflatex trên máy, qua app MathDoc cho Mac)
    const media = [];
    if (figs.length) {
      const render = opts.renderFigure;
      for (const f of figs) {
        if (opts.onProgress) opts.onProgress(`Đang vẽ hình ${f.n}/${figs.length}…`);
        let r = null, err = "";
        if (render) {
          const doc = `\\documentclass[tikz,border=1pt,12pt]{standalone}\n\\usepackage{amsmath}\\usepackage[T5]{fontenc}\\usepackage[utf8]{inputenc}\\usepackage{newtxmath}\\renewcommand{\\rmdefault}{ptm}\n\\usepackage{graphicx,tkz-tab,tkz-euclide,pgfplots}\\pgfplotsset{compat=1.17}\n\\usetikzlibrary{calc,arrows.meta,angles,quotes,intersections,patterns,decorations.markings,positioning,3d}\n` +
            (opts.dir ? `\\graphicspath{{${opts.dir.replace(/\/?$/, "/")}}}\n` : "") + figPre + "\n\\begin{document}\n" + (f.img ? `\\begin{tikzpicture}\\node[inner sep=0]{${f.src}};\\end{tikzpicture}` : f.src) + "\n\\end{document}\n";
          try { r = await render(doc); } catch (e) { err = e.message || String(e); }
        } else err = "cần mở bằng app MathDoc trên Mac (có TeX Live) để vẽ";
        if (!r) { warnings.push(`Hình ${f.n}: ${err}`); f.xml = run(`[Hình ${f.n}: ${err}]`, { color: "FF0000" }); continue; }
        const wPt = r.wPt, hPt = r.hPt;
        let wTw = wPt * 20; if (f.maxTw && wTw > f.maxTw) wTw = f.maxTw;
        const cx = Math.round(wTw * 635), cy = Math.round(wTw * (hPt / wPt) * 635), k = media.length + 1;
        media.push({ k, png: r.png, svg: r.svg });
        f.xml = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${9000 + k}" name="Hinh ${k}"/>` +
          `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
          `<pic:nvPicPr><pic:cNvPr id="${9000 + k}" name="hinh${k}.svg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdTexFig${k}p">` +
          (r.svg ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="rIdTexFig${k}s"/></a:ext></a:extLst>` : "") +
          `</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      }
      body = body.replace(/\u0001FIG(\d+)\u0001/g, (a, k) => figs[k - 1].xml || "");
    }

    let xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}</w:body></w:document>`;
    // công thức kiểu MathType (Times New Roman), cỡ chữ của đề
    const dom = new DOMParser().parseFromString(xml, "application/xml");
    if (dom.getElementsByTagName("parsererror").length) throw new Error("Không dựng được XML của đề");
    const oms = Array.from(dom.getElementsByTagNameNS(NS_M, "oMath"));
    for (const om of oms) toMathTypeStyle(om, "Times New Roman", { sz: fs * 2 });
    if (opts.inlineBig !== false) for (const om of oms) inlineFracSize(om, fs * 2);
    xml = new XMLSerializer().serializeToString(dom);
    if (!xml.startsWith("<?xml")) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + xml;

    const z = await JSZip.loadAsync(await (await newDocumentBlob("blank")).arrayBuffer());
    z.file("word/document.xml", xml);
    let styles = await z.file("word/styles.xml").async("string");
    z.file("word/styles.xml", styles.replace(/<w:sz w:val="24"\/><w:szCs w:val="24"\/>/, `<w:sz w:val="${fs * 2}"/><w:szCs w:val="${fs * 2}"/>`));
    if (hfParts.length) {
      let rels = await z.file("word/_rels/document.xml.rels").async("string");
      let ct = await z.file("[Content_Types].xml").async("string");
      for (const h of hfParts) {
        const kindName = h.kind === "foot" ? "footer" : "header";
        z.file(`word/${kindName}1.xml`, h.xml);
        rels = rels.replace("</Relationships>", `<Relationship Id="rIdTex${h.tag}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kindName}" Target="${kindName}1.xml"/></Relationships>`);
        ct = ct.replace("</Types>", `<Override PartName="/word/${kindName}1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kindName}+xml"/></Types>`);
      }
      z.file("word/_rels/document.xml.rels", rels);
      z.file("[Content_Types].xml", ct);
    }
    if (media.length) {
      let rels = await z.file("word/_rels/document.xml.rels").async("string");
      const IMG = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
      for (const f of media) {
        z.file(`word/media/hinh${f.k}.png`, f.png);
        rels = rels.replace("</Relationships>", `<Relationship Id="rIdTexFig${f.k}p" Type="${IMG}" Target="media/hinh${f.k}.png"/>` + (f.svg ? `<Relationship Id="rIdTexFig${f.k}s" Type="${IMG}" Target="media/hinh${f.k}.svg"/>` : "") + "</Relationships>");
        if (f.svg) z.file(`word/media/hinh${f.k}.svg`, f.svg);
      }
      z.file("word/_rels/document.xml.rels", rels);
      let ct = await z.file("[Content_Types].xml").async("string");
      if (!/Extension="svg"/i.test(ct)) ct = ct.replace("</Types>", '<Default Extension="svg" ContentType="image/svg+xml"/></Types>');
      z.file("[Content_Types].xml", ct);
    }
    const blob = await z.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const stats = { questions: qCount, equations: oms.length, figures: media.length, figuresWanted: figs.length };
    return { blob, warnings, stats };
  }
  return { toDocx, parseDoc, blocks };
})();

// ============================================================ Vẽ hình: mẫu hình quen thuộc lớp 10–12 -> mã TikZ
// Mỗi mẫu: tham số (ô nhập) -> mã TikZ. App MathDoc cho Mac vẽ bằng pdflatex trên máy rồi chèn SVG + PNG.
const FIG = (() => {
  const PREAMBLE = "\\documentclass[tikz,border=2pt,12pt]{standalone}\n\\usepackage{amsmath}\\usepackage[T5]{fontenc}\\usepackage[utf8]{inputenc}\\usepackage{newtxmath}\\renewcommand{\\rmdefault}{ptm}\n" +
    "\\usepackage{tkz-tab,tkz-euclide,pgfplots}\\pgfplotsset{compat=1.17}\n\\usetikzlibrary{calc,arrows.meta,angles,quotes,intersections,patterns,decorations.markings,positioning,3d}\n";
  const doc = (body) => PREAMBLE + "\\begin{document}\n" + body + "\n\\end{document}\n";

  // ---------------------------------------------------------- tiện ích
  const list = (s) => String(s ?? "").split(/\s*[,;]\s*(?![^()]*\))/).map((x) => x.trim()).filter((x) => x !== "");
  const csv = (s) => String(s ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "");
  const num = (v, d = 0) => { const x = parseFloat(String(v).replace(",", ".")); return Number.isFinite(x) ? x : d; };
  const f2 = (x) => String(Math.round(x * 1000) / 1000);
  // giá trị người dùng gõ -> LaTeX: -oo / +oo / -vc / +vc -> vô cực; giữ nguyên nếu đã có $
  function tex(v) {
    let s = String(v ?? "").trim();
    if (!s) return "";
    if (s.includes("$")) return s;
    s = s.replace(/([+-]?)\s*(?:oo|∞|vc|\\infty)/gi, (a, sg) => `${sg}\\infty`);
    return `$${s}$`;
  }
  const lbl = (name, pos, at) => `\\node[${pos}] at (${at}) {$${name}$};`;
  const dirPos = (dx, dy) => {
    const a = (Math.atan2(dy, dx) * 180) / Math.PI;
    const P = [[-22.5, "right"], [22.5, "above right"], [67.5, "above"], [112.5, "above left"], [157.5, "left"], [202.5, "below left"], [247.5, "below"], [292.5, "below right"], [337.5, "right"]];
    const b = (a + 360) % 360;
    for (let i = P.length - 1; i >= 0; i--) if (b >= ((P[i][0] + 360) % 360) && (i === 0 || true)) { /* tìm khoảng chứa b */ }
    const idx = Math.round(b / 45) % 8;
    return ["right", "above right", "above", "above left", "left", "below left", "below", "below right"][idx];
  };
  // nhãn các đỉnh: đẩy ra xa tâm hình
  function labels(pts, names, center) {
    return names.map((n, i) => {
      const p = pts[i];
      if (!p || !n) return "";
      const pos = dirPos(p[0] - center[0], p[1] - center[1]);
      return `\\node[${pos}] at (${f2(p[0])},${f2(p[1])}) {$${n}$};`;
    }).join("\n");
  }
  const centroid = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  const P = (p) => `(${f2(p[0])},${f2(p[1])})`;
  const names = (s, n) => {
    const t = String(s || "").trim();
    const arr = /[,\s]/.test(t) ? t.split(/[,\s]+/).filter(Boolean) : (t.match(/[A-Za-z]'*|\\[a-zA-Z]+/g) || []);
    while (arr.length < n) arr.push("");
    return arr.slice(0, n);
  };
  const rightAngle = (a, b, c, s = 0.22) => { // dấu góc vuông tại b
    const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    const p1 = [b[0] + (u[0] / lu) * s, b[1] + (u[1] / lu) * s], p3 = [b[0] + (v[0] / lv) * s, b[1] + (v[1] / lv) * s];
    const p2 = [p1[0] + p3[0] - b[0], p1[1] + p3[1] - b[1]];
    return `\\draw ${P(p1)}--${P(p2)}--${P(p3)};`;
  };

  // ---------------------------------------------------------- bảng biến thiên / xét dấu (tkz-tab)
  function signsRow(xs, signs, marks) {
    // ,+,0,-,d,-,0,+,
    const out = [""];
    for (let i = 0; i < signs.length; i++) {
      out.push(signs[i]);
      if (i < signs.length - 1) { const m = (marks[i] || "0").trim(); out.push(m === "||" || /^kx|d$/i.test(m) ? "d" : m === "" || m === "-" ? "t" : m === "0" ? "z" : m); }
    }
    out.push("");
    return out.join(",");
  }
  function bbt(p) {
    const xs = list(p.xs).map(tex), signs = csv(p.signs).map((s) => (s.startsWith("-") ? "-" : "+")), marks = csv(p.marks), vals = list(p.vals);
    const n = xs.length;
    if (signs.length !== n - 1) throw new Error(`Cần ${n - 1} dấu của đạo hàm (số mốc x là ${n})`);
    const fn = p.fname || "f", v = p.var || "x";
    let body = `\\begin{tikzpicture}\n\\tkzTabInit[lgt=1.6,espcl=${num(p.space, 2.4)}]{$${v}$/0.8,$${fn}'(${v})$/0.8,$${fn}(${v})$/2}{${xs.join(",")}}\n`;
    body += `\\tkzTabLine{${signsRow(xs, signs, marks)}}\n`;
    const items = [];
    for (let i = 0; i < n; i++) {
      const raw = vals[i] ?? "";
      const L = signs[i - 1], R = signs[i];
      const undef = i > 0 && i < n - 1 && /^(\|\||d|kx)$/i.test((marks[i - 1] || "").trim());
      if (undef) {
        const [a, b] = raw.split("|").map((x) => tex(x || ""));
        items.push(`${L === "+" ? "+" : "-"}D${R === "+" ? "-" : "+"}/${a || "$+\\infty$"}/${b || "$-\\infty$"}`);
        continue;
      }
      let pos;
      if (i === 0) pos = R === "+" ? "-" : "+";
      else if (i === n - 1) pos = L === "+" ? "+" : "-";
      else if (L === "+" && R === "-") pos = "+";
      else if (L === "-" && R === "+") pos = "-";
      else { items.push("R/"); continue; }
      items.push(`${pos}/${tex(raw)}`);
    }
    body += `\\tkzTabVar{${items.join(",")}}\n\\end{tikzpicture}`;
    return body;
  }
  function bxd(p) {
    const xs = list(p.xs).map(tex), signs = csv(p.signs).map((s) => (s.startsWith("-") ? "-" : "+")), marks = csv(p.marks);
    if (signs.length !== xs.length - 1) throw new Error(`Cần ${xs.length - 1} dấu (số mốc x là ${xs.length})`);
    return `\\begin{tikzpicture}\n\\tkzTabInit[lgt=1.6,espcl=${num(p.space, 2.2)}]{$${p.var || "x"}$/0.8,$${p.fx || "f(x)"}$/0.8}{${xs.join(",")}}\n\\tkzTabLine{${signsRow(xs, signs, marks)}}\n\\end{tikzpicture}`;
  }

  // ---------------------------------------------------------- đồ thị (pgfplots)
  function expr(e) { // biểu thức người dùng -> pgfplots (lượng giác tính theo radian)
    return String(e || "x").replace(/\*\*/g, "^").replace(/\bln\b/g, "ln").replace(/\blog\b/g, "log10").replace(/\bsqrt\b/g, "sqrt").replace(/(\d)([a-z(])/gi, "$1*$2").replace(/\)\(/g, ")*(");
  }
  function axisOpts(p, extra = "") {
    const xt = p.xticks ? `xtick={${p.xticks}}` : "xtick=\\empty", yt = p.yticks ? `ytick={${p.yticks}}` : "ytick=\\empty";
    return `axis lines=middle,axis line style={-{Stealth}},xmin=${num(p.xmin, -3)},xmax=${num(p.xmax, 3)},ymin=${num(p.ymin, -3)},ymax=${num(p.ymax, 3)},${xt},${yt},` +
      `xlabel=$x$,ylabel=$y$,every axis x label/.style={at={(ticklabel* cs:1)},anchor=west},every axis y label/.style={at={(ticklabel* cs:1)},anchor=south},` +
      `width=${num(p.width, 7)}cm,height=${num(p.height, 6)}cm,samples=300,trig format plots=rad,tick label style={font=\\small},clip=false${p.grid ? ",grid=major,grid style={dotted,gray}" : ""}${extra}`;
  }
  function graph(p) {
    const ymin = num(p.ymin, -3), ymax = num(p.ymax, 3), xmin = num(p.xmin, -3), xmax = num(p.xmax, 3);
    const dom = p.domain ? p.domain.replace(";", ":") : `${xmin}:${xmax}`;
    let b = `\\begin{tikzpicture}\n\\begin{axis}[${axisOpts(p)}]\n`;
    const fs = String(p.f || "x^3-3*x").split("|").map((x) => x.trim()).filter(Boolean);
    fs.forEach((f, i) => { b += `\\addplot[${i ? "dashed," : ""}thick,domain=${dom},restrict y to domain=${ymin - 2}:${ymax + 2},unbounded coords=jump]{${expr(f)}};\n`; });
    for (const a of csv(p.vasym)) b += `\\addplot[dashed,thin] coordinates {(${num(a)},${ymin})(${num(a)},${ymax})};\n`;
    for (const a of csv(p.hasym)) b += `\\addplot[dashed,thin,domain=${xmin}:${xmax}]{${num(a)}};\n`;
    for (const pt of list(p.points)) {
      const m = /^([A-Za-z]?'*)\s*\(?\s*(-?[\d.,]+)\s*;\s*(-?[\d.,]+)\s*\)?$/.exec(pt.replace(/\s/g, ""));
      if (!m) continue;
      const x = num(m[2]), y = num(m[3]);
      b += `\\addplot[dashed,thin] coordinates {(${x},0)(${x},${y})(0,${y})};\n\\fill (axis cs:${x},${y}) circle (1.6pt)${m[1] ? ` node[above right]{$${m[1]}$}` : ""};\n`;
    }
    b += `\\node[below left] at (axis cs:0,0) {$O$};\n\\end{axis}\n\\end{tikzpicture}`;
    return b;
  }
  function parabola(p) {
    const a = num(p.a, 1), bb = num(p.b, -2), c = num(p.c, -3);
    if (!a) throw new Error("a phải khác 0");
    const xv = -bb / (2 * a), yv = c - (bb * bb) / (4 * a);
    const span = Math.max(2.2, Math.sqrt(Math.abs(4 / a)) + 0.6);
    const f = (x) => a * x * x + bb * x + c;
    const xmin = Math.min(-1, Math.floor(xv - span)), xmax = Math.max(1, Math.ceil(xv + span));
    const ys = [f(xmin), f(xmax), yv, 0, c];
    const ymin = Math.floor(Math.min(...ys, -1)) - 0.5, ymax = Math.ceil(Math.max(...ys, 1)) + 0.5;
    const roots = []; const D = bb * bb - 4 * a * c;
    if (D >= 0) { roots.push((-bb - Math.sqrt(D)) / (2 * a), (-bb + Math.sqrt(D)) / (2 * a)); }
    const xt = [...new Set([xv, ...roots].map((x) => Math.round(x * 100) / 100))].filter((x) => x !== 0).sort((u, v) => u - v);
    let s = `\\begin{tikzpicture}\n\\begin{axis}[${axisOpts({ xmin, xmax, ymin, ymax, xticks: xt.join(","), yticks: [...new Set([Math.round(yv * 100) / 100, c])].filter((y) => y !== 0).join(","), width: p.width, height: p.height })}]\n`;
    s += `\\addplot[thick,domain=${f2(Math.max(xmin, xv - span))}:${f2(Math.min(xmax, xv + span))}]{${a}*x^2+(${bb})*x+(${c})};\n`;
    if (p.vertex !== false && p.vertex !== "0") s += `\\addplot[dashed,thin] coordinates {(${f2(xv)},0)(${f2(xv)},${f2(yv)})(0,${f2(yv)})};\n\\fill (axis cs:${f2(xv)},${f2(yv)}) circle (1.6pt) node[${a > 0 ? "below" : "above"}]{$I$};\n`;
    s += `\\node[below left] at (axis cs:0,0) {$O$};\n\\end{axis}\n\\end{tikzpicture}`;
    return s;
  }

  // ---------------------------------------------------------- đường tròn lượng giác
  function unitCircle(p) {
    const r = 2.2, deg = num(p.angle, 60), t = (deg * Math.PI) / 180, M = [r * Math.cos(t), r * Math.sin(t)];
    let s = `\\begin{tikzpicture}[>=Stealth]\n\\draw[->] (-${r + 0.7},0)--(${r + 0.8},0) node[below]{$x$};\n\\draw[->] (0,-${r + 0.7})--(0,${r + 0.8}) node[left]{$y$};\n\\draw (0,0) circle (${r});\n`;
    s += `\\node[below left] at (0,0) {$O$};\\node[below right] at (${r},0) {$A$};\\node[above left] at (0,${r}) {$B$};\\node[below left] at (-${r},0) {$A'$};\\node[below left] at (0,-${r}) {$B'$};\n`;
    s += `\\draw[thick] (0,0)--${P(M)};\\fill ${P(M)} circle (1.6pt);\\node[${dirPos(M[0], M[1])}] at ${P(M)} {$M$};\n`;
    s += `\\draw[->] (0.6,0) arc (0:${deg}:0.6);\\node at (${f2(0.95 * Math.cos(t / 2))},${f2(0.95 * Math.sin(t / 2))}) {$${p.alpha || "\\alpha"}$};\n`;
    if (p.proj !== false && p.proj !== "0") {
      s += `\\draw[dashed] ${P(M)}--(${f2(M[0])},0) ${P(M)}--(0,${f2(M[1])});\n`;
      s += `\\node[${M[1] >= 0 ? "below" : "above"}] at (${f2(M[0])},0) {$\\cos${p.alpha || "\\alpha"}$};\\node[${M[0] >= 0 ? "left" : "right"}] at (0,${f2(M[1])}) {$\\sin${p.alpha || "\\alpha"}$};\n`;
    }
    return s + "\\end{tikzpicture}";
  }

  // ---------------------------------------------------------- hệ trục Oxy: điểm, véctơ, đoạn thẳng
  function oxy(p) {
    const pts = {};
    for (const it of list(p.points)) {
      const m = /^([A-Za-z]'*)\s*\(\s*(-?[\d.,]+)\s*;\s*(-?[\d.,]+)\s*\)$/.exec(it.replace(/\s/g, ""));
      if (m) pts[m[1]] = [num(m[2]), num(m[3])];
    }
    pts.O = pts.O || [0, 0];
    const xs = Object.values(pts).map((q) => q[0]), ys = Object.values(pts).map((q) => q[1]);
    const xmin = Math.min(-1, ...xs) - 0.8, xmax = Math.max(1, ...xs) + 0.8, ymin = Math.min(-1, ...ys) - 0.8, ymax = Math.max(1, ...ys) + 0.8;
    const sc = num(p.scale, 0.8);
    let s = `\\begin{tikzpicture}[scale=${sc},>=Stealth]\n`;
    if (p.grid) s += `\\draw[help lines,gray!40] (${Math.ceil(xmin)},${Math.ceil(ymin)}) grid (${Math.floor(xmax)},${Math.floor(ymax)});\n`;
    s += `\\draw[->] (${f2(xmin)},0)--(${f2(xmax)},0) node[below]{$x$};\n\\draw[->] (0,${f2(ymin)})--(0,${f2(ymax)}) node[left]{$y$};\n\\node[below left] at (0,0) {$O$};\n`;
    for (const seg of csv(p.segments)) { const [a, b] = names(seg, 2); if (pts[a] && pts[b]) s += `\\draw ${P(pts[a])}--${P(pts[b])};\n`; }
    for (const v of csv(p.vectors)) { const [a, b] = names(v, 2); if (pts[a] && pts[b]) s += `\\draw[->,thick] ${P(pts[a])}--${P(pts[b])};\n`; }
    for (const [n, q] of Object.entries(pts)) {
      if (n === "O") continue;
      s += `\\fill ${P(q)} circle (${f2(1.6 / sc)}pt);\\node[${dirPos(q[0] || 0.01, q[1] || 0.01)}] at ${P(q)} {$${n}$};\n`;
      if (p.proj) s += `\\draw[dashed,thin] ${P(q)}--(${f2(q[0])},0) node[${q[1] >= 0 ? "below" : "above"}]{\\small $${f2(q[0])}$} ${P(q)}--(0,${f2(q[1])}) node[${q[0] >= 0 ? "left" : "right"}]{\\small $${f2(q[1])}$};\n`;
    }
    return s + "\\end{tikzpicture}";
  }

  // ---------------------------------------------------------- tam giác
  function triangle(p) {
    const [nA, nB, nC] = names(p.names || "ABC", 3);
    let A, B, C;
    switch (p.kind) {
      case "vuong": A = [0, 0]; B = [0, 2.6]; C = [4, 0]; break;            // vuông tại A
      case "can": A = [2, 3]; B = [0, 0]; C = [4, 0]; break;                // cân tại A
      case "deu": A = [2, 3.464]; B = [0, 0]; C = [4, 0]; break;
      default: A = [1.2, 3]; B = [0, 0]; C = [4.4, 0];
    }
    const G = centroid([A, B, C]);
    let s = `\\begin{tikzpicture}\n\\draw ${P(A)}--${P(B)}--${P(C)}--cycle;\n`;
    if (p.kind === "vuong") s += rightAngle(B, A, C) + "\n";
    const foot = (P0, Q, R) => { const d = [R[0] - Q[0], R[1] - Q[1]]; const t = ((P0[0] - Q[0]) * d[0] + (P0[1] - Q[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]); return [Q[0] + t * d[0], Q[1] + t * d[1]]; };
    if (p.altitude && p.kind !== "vuong") { const H = foot(A, B, C); s += `\\draw ${P(A)}--${P(H)};\n${rightAngle(A, H, C)}\n\\node[below] at ${P(H)} {$H$};\n`; }
    if (p.median) { const M = [(B[0] + C[0]) / 2, (B[1] + C[1]) / 2]; s += `\\draw ${P(A)}--${P(M)};\\node[below] at ${P(M)} {$M$};\n`; }
    if (p.circum) {
      const ax = A[0], ay = A[1], bx = B[0], by = B[1], cx = C[0], cy = C[1];
      const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
      const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
      s += `\\draw (${f2(ux)},${f2(uy)}) circle (${f2(Math.hypot(ax - ux, ay - uy))});\\fill (${f2(ux)},${f2(uy)}) circle (1.4pt) node[below]{$O$};\n`;
    }
    if (p.angleA) s += `\\draw pic[draw,angle radius=5mm,"$${p.angleA}$",angle eccentricity=1.7]{angle=tB--tA--tC};\n`;
    s = `\\coordinate (tA) at ${P(A)};\\coordinate (tB) at ${P(B)};\\coordinate (tC) at ${P(C)};\n` + s;
    s += labels([A, B, C], [nA, nB, nC], G) + "\n";
    if (p.sides) { const [a, b, c] = csv(p.sides); const mid = (X, Y, pos, t) => (t ? `\\node[${pos}] at ${P([(X[0] + Y[0]) / 2, (X[1] + Y[1]) / 2])} {$${t}$};\n` : ""); s += mid(B, C, "below", a) + mid(A, C, "above right", b) + mid(A, B, "left", c); }
    return "\\begin{tikzpicture}\n" + s.replace("\\begin{tikzpicture}\n", "") + "\\end{tikzpicture}";
  }

  // ---------------------------------------------------------- hình không gian (phối cảnh quen thuộc trong SGK)
  function pyramid(p) {
    const base = p.base || "binhhanh";
    const nm = names(p.names || (base === "tamgiac" ? "SABC" : "SABCD"), base === "tamgiac" ? 4 : 5);
    const S0 = nm[0], bn = nm.slice(1);
    const h = num(p.h, 3.2);
    let pts, hidden, visible;
    if (base === "tamgiac") {
      pts = [[0, 0], [1.6, -1.1], [4, 0]];               // A trái, B trước, C phải
      visible = [[0, 1], [1, 2]]; hidden = [[0, 2]];
    } else {
      // A trước-trái, B trước-phải, C sau-phải, D sau-trái (cạnh AD, DC, SD khuất) — cách vẽ quen thuộc trong SGK
      pts = { vuong: [[0, 0], [3.2, 0], [4.5, 1.2], [1.3, 1.2]], chunhat: [[0, 0], [3.9, 0], [5.1, 1.1], [1.2, 1.1]],
              binhhanh: [[0, 0], [3.2, 0], [4.6, 1.2], [1.4, 1.2]], thang: [[0, 0], [4.2, 0], [3.2, 1.2], [1.3, 1.2]] }[base] || [[0, 0], [3.2, 0], [4.5, 1.2], [1.3, 1.2]];
      visible = [[0, 1], [1, 2]]; hidden = [[2, 3], [3, 0]];
    }
    const nB = pts.length;
    const O = base === "tamgiac" ? centroid(pts) : [(pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2];
    const foot = p.apex === "deu" ? O : p.apex === "vuongB" ? pts[1] : pts[0];
    const S = [foot[0], foot[1] + h];
    const hiddenV = base === "tamgiac" ? [] : [3];      // cạnh bên khuất: tới đỉnh sau
    let s = `\\begin{tikzpicture}[line join=round]\n`;
    for (const [i, j] of visible) s += `\\draw ${P(pts[i])}--${P(pts[j])};\n`;
    for (const [i, j] of hidden) s += `\\draw[dashed] ${P(pts[i])}--${P(pts[j])};\n`;
    for (let i = 0; i < nB; i++) s += `\\draw${hiddenV.includes(i) ? "[dashed]" : ""} ${P(S)}--${P(pts[i])};\n`;
    if (p.apex === "deu") {
      s += `\\draw[dashed] ${P(S)}--${P(O)};\n`;
      if (base !== "tamgiac") s += `\\draw[dashed] ${P(pts[0])}--${P(pts[2])} ${P(pts[1])}--${P(pts[3])};\n`;
      s += `\\fill ${P(O)} circle (1.3pt) node[below]{$${base === "tamgiac" ? "G" : "O"}$};\n`;
    } else {
      const k = p.apex === "vuongB" ? 1 : 0;
      s += rightAngle(S, pts[k], pts[(k + 1) % nB], 0.2) + "\n";
    }
    if (p.diag && p.apex !== "deu" && base !== "tamgiac") s += `\\draw[dashed] ${P(pts[0])}--${P(pts[2])} ${P(pts[1])}--${P(pts[3])};\n`;
    s += labels([S, ...pts], [S0, ...bn], centroid([S, ...pts])) + "\n";
    return s + "\\end{tikzpicture}";
  }
  function prism(p) {
    const kind = p.kind || "langtru3";
    const h = num(p.h, 2.8);
    let base, hidden, nm;
    if (kind === "langtru3") { base = [[0, 0], [1.4, -1], [3.6, 0]]; hidden = [[0, 2]]; nm = names(p.names || "ABC", 3); }
    else {
      const w = kind === "lapphuong" ? 2.6 : 3.6, d = kind === "lapphuong" ? 1.3 : 1.5;
      base = [[0, 0], [w, 0], [w + d, d * 0.75], [d, d * 0.75]];
      hidden = [[2, 3], [3, 0]]; nm = names(p.names || "ABCD", 4);
      if (kind === "lapphuong") base = base.map((q) => q);
    }
    const H = kind === "lapphuong" ? 2.6 : h;
    const top = base.map((q) => [q[0], q[1] + H]);
    const n = base.length, hidV = kind === "langtru3" ? [] : [3];
    let s = `\\begin{tikzpicture}[line join=round]\n`;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const dash = hidden.some(([a, b]) => (a === i && b === j) || (a === j && b === i));
      s += `\\draw${dash ? "[dashed]" : ""} ${P(base[i])}--${P(base[j])};\n\\draw ${P(top[i])}--${P(top[j])};\n`;
      s += `\\draw${hidV.includes(i) ? "[dashed]" : ""} ${P(base[i])}--${P(top[i])};\n`;
    }
    const all = [...base, ...top], C = centroid(all);
    s += labels(all, [...nm, ...nm.map((x) => (x ? x + "'" : ""))], C) + "\n";
    return s + "\\end{tikzpicture}";
  }
  function solid(p) { // nón, trụ, cầu
    const r = num(p.r, 1.6), h = num(p.h, 3), ry = r * 0.32;
    let s = "\\begin{tikzpicture}\n";
    if (p.kind === "cau") {
      s += `\\draw (0,0) circle (${r});\n\\draw (${-r},0) arc (180:360:${r} and ${f2(ry)});\n\\draw[dashed] (${r},0) arc (0:180:${r} and ${f2(ry)});\n\\fill (0,0) circle (1.3pt) node[above]{$O$};\n\\draw[dashed] (0,0)--(${r},0) node[midway,above]{$R$};\n`;
    } else if (p.kind === "tru") {
      s += `\\draw (0,${h}) ellipse (${r} and ${f2(ry)});\n\\draw (${-r},0) arc (180:360:${r} and ${f2(ry)});\n\\draw[dashed] (${r},0) arc (0:180:${r} and ${f2(ry)});\n\\draw (${-r},0)--(${-r},${h}) (${r},0)--(${r},${h});\n`;
      s += `\\draw[dashed] (0,0)--(0,${h}) (0,0)--(${r},0) node[midway,below]{$r$};\\fill (0,0) circle (1.3pt) node[below left]{$O$};\\fill (0,${h}) circle (1.3pt) node[above left]{$O'$};\n`;
    } else {
      s += `\\draw (${-r},0) arc (180:360:${r} and ${f2(ry)});\n\\draw[dashed] (${r},0) arc (0:180:${r} and ${f2(ry)});\n\\draw (${-r},0)--(0,${h})--(${r},0);\n`;
      s += `\\draw[dashed] (0,${h})--(0,0)--(${r},0) node[midway,below]{$r$};\\fill (0,0) circle (1.3pt) node[below left]{$O$};\\node[above] at (0,${h}) {$S$};\n${rightAngle([0, h], [0, 0], [r, 0], 0.18)}\n`;
    }
    return s + "\\end{tikzpicture}";
  }
  function oxyz(p) {
    const k = 0.5; // phối cảnh: trục x hướng xuống trái
    const pr = (x, y, z) => [y - k * x * 0.85, z - k * x * 0.6];
    const L = num(p.len, 3.2);
    let s = `\\begin{tikzpicture}[>=Stealth]\n\\draw[->] (0,0)--${P(pr(L, 0, 0))} node[below left]{$x$};\n\\draw[->] (0,0)--${P(pr(0, L + 0.6, 0))} node[right]{$y$};\n\\draw[->] (0,0)--${P(pr(0, 0, L))} node[above]{$z$};\n\\node[left] at (0,0) {$O$};\n`;
    for (const it of list(p.points)) {
      const m = /^([A-Za-z]'*)\s*\(\s*(-?[\d.,]+)\s*;\s*(-?[\d.,]+)\s*;\s*(-?[\d.,]+)\s*\)$/.exec(it.replace(/\s/g, ""));
      if (!m) continue;
      const [x, y, z] = [num(m[2]), num(m[3]), num(m[4])];
      const M = pr(x, y, z), Mxy = pr(x, y, 0);
      if (p.proj !== false && p.proj !== "0") s += `\\draw[dashed,thin] ${P(pr(x, 0, 0))}--${P(Mxy)}--${P(pr(0, y, 0))} ${P(Mxy)}--${P(M)};\n`;
      s += `\\fill ${P(M)} circle (1.5pt) node[above right]{$${m[1]}$};\n`;
    }
    return s + "\\end{tikzpicture}";
  }

  // ---------------------------------------------------------- trục số, biểu đồ cột
  function numberLine(p) {
    // tập: (-oo;2] ∪ (5;+oo)  — phần thuộc tập tô đậm, đầu mút tròn rỗng / đặc, phần không thuộc gạch chéo (tuỳ chọn)
    const parts = String(p.set || "(-oo;2]").split(/∪|\bU\b|\bhoặc\b/).map((x) => x.trim()).filter(Boolean);
    const segs = parts.map((t) => {
      const m = /^([[(\]])\s*([^;]+?)\s*;\s*([^\])[]+?)\s*([\])[])$/.exec(t);
      if (!m) throw new Error("Viết tập dạng (a;b], [a;+oo) …");
      const v = (x) => (/oo|∞/.test(x) ? (x.includes("-") ? -Infinity : Infinity) : num(x));
      return { lo: v(m[2]), hi: v(m[3]), lc: m[1] === "[", rc: m[4] === "]", lt: m[2], ht: m[3] };
    });
    const fin = segs.flatMap((s) => [s.lo, s.hi]).filter(Number.isFinite);
    const mn = Math.min(...fin, 0), mx = Math.max(...fin, 0), pad = Math.max(1.5, (mx - mn) * 0.25);
    const X0 = mn - pad, X1 = mx + pad, W = 9, sx = (x) => (Math.min(Math.max(x, X0), X1) - X0) / (X1 - X0) * W;
    let s = `\\begin{tikzpicture}[>=Stealth]\n\\draw[->] (0,0)--(${W + 0.4},0);\n`;
    for (const g of segs) {
      const a = sx(g.lo), b = sx(g.hi);
      s += `\\draw[line width=2.2pt] (${f2(a)},0)--(${f2(b)},0);\n`;
      for (const [x, closed, t] of [[g.lo, g.lc, g.lt], [g.hi, g.rc, g.ht]]) if (Number.isFinite(x)) s += `\\draw[fill=${closed ? "black" : "white"}] (${f2(sx(x))},0) circle (2.4pt) node[below=3pt]{$${t.replace(/,/g, "{,}")}$};\n`;
    }
    return s + "\\end{tikzpicture}";
  }
  function barChart(p) {
    const labs = csv(p.labels), vals = csv(p.values).map((x) => num(x));
    if (!labs.length || labs.length !== vals.length) throw new Error("Số nhãn và số giá trị phải bằng nhau");
    const coords = labs.map((l, i) => `({${l}},${vals[i]})`).join(" ");
    return `\\begin{tikzpicture}\n\\begin{axis}[ybar,bar width=${num(p.bw, 0.6)}cm,symbolic x coords={${labs.map((l) => `{${l}}`).join(",")}},xtick=data,ymin=0,enlarge x limits=0.15,nodes near coords,` +
      `axis lines*=left,ylabel={${p.ylabel || "Tần số"}},xlabel={${p.xlabel || ""}},width=${num(p.width, 9)}cm,height=6cm,tick label style={font=\\small}]\n\\addplot[fill=gray!40,draw=black] coordinates {${coords}};\n\\end{axis}\n\\end{tikzpicture}`;
  }

  // ---------------------------------------------------------- danh mục mẫu (hiện trong hộp thoại Vẽ hình)
  const F = (key, label, def, type = "text", opts) => ({ key, label, def, type, opts });
  const TEMPLATES = [
    { id: "bbt", group: "Bảng & đồ thị", name: "Bảng biến thiên", build: bbt, fields: [
      F("xs", "Các mốc x (cách nhau dấu phẩy; -oo, +oo là vô cực)", "-oo, -1, 1, +oo"),
      F("signs", "Dấu f'(x) trên từng khoảng", "+, -, +"),
      F("marks", "Tại các mốc giữa (0 hoặc || nếu không xác định)", "0, 0"),
      F("vals", "Giá trị f(x) tại từng mốc (mốc ||: trái|phải)", "-oo, 3, -1, +oo"),
      F("fname", "Tên hàm", "f"), F("var", "Biến", "x"), F("space", "Khoảng cách các mốc (cm)", "2.4", "number")] },
    { id: "bxd", group: "Bảng & đồ thị", name: "Bảng xét dấu", build: bxd, fields: [
      F("xs", "Các mốc x", "-oo, -2, 3, +oo"), F("signs", "Dấu trên từng khoảng", "+, -, +"),
      F("marks", "Tại các mốc giữa (0 hoặc ||)", "0, 0"), F("fx", "Biểu thức", "f(x)"), F("var", "Biến", "x")] },
    { id: "graph", group: "Bảng & đồ thị", name: "Đồ thị hàm số", build: graph, fields: [
      F("f", "y = (dùng ^, sqrt(), exp(), ln(), sin(); nhiều hàm cách nhau |)", "x^3-3*x^2+2"),
      F("xmin", "x nhỏ nhất", "-2", "number"), F("xmax", "x lớn nhất", "3.5", "number"),
      F("ymin", "y nhỏ nhất", "-3", "number"), F("ymax", "y lớn nhất", "3.5", "number"),
      F("xticks", "Vạch số trên Ox", "-1,1,2,3"), F("yticks", "Vạch số trên Oy", "-2,2"),
      F("vasym", "Tiệm cận đứng x =", ""), F("hasym", "Tiệm cận ngang y =", ""),
      F("points", "Điểm đánh dấu, vd A(2;-2)", "(2;-2)"), F("grid", "Lưới ô vuông", false, "check")] },
    { id: "parabol", group: "Lớp 10", name: "Parabol y = ax² + bx + c", build: parabola, fields: [
      F("a", "a", "1", "number"), F("b", "b", "-2", "number"), F("c", "c", "-3", "number"), F("vertex", "Đánh dấu đỉnh I", true, "check")] },
    { id: "oxy", group: "Lớp 10", name: "Hệ trục Oxy: điểm, véctơ", build: oxy, fields: [
      F("points", "Các điểm, vd A(1;2), B(4;1), C(2;-1)", "A(1;3), B(4;1), C(2;-1)"),
      F("segments", "Đoạn thẳng, vd AB, BC", "AB, BC, CA"), F("vectors", "Véctơ, vd OA", ""),
      F("proj", "Kẻ hình chiếu xuống trục", false, "check"), F("grid", "Lưới ô vuông", false, "check"), F("scale", "Tỉ lệ", "0.8", "number")] },
    { id: "triangle", group: "Lớp 10", name: "Tam giác", build: triangle, fields: [
      F("kind", "Loại", "thuong", "select", [["thuong", "Tam giác thường"], ["vuong", "Vuông tại đỉnh thứ nhất"], ["can", "Cân tại đỉnh thứ nhất"], ["deu", "Đều"]]),
      F("names", "Tên đỉnh", "ABC"), F("altitude", "Đường cao AH", true, "check"), F("median", "Trung tuyến AM", false, "check"),
      F("circum", "Đường tròn ngoại tiếp", false, "check"), F("angleA", "Ghi góc tại A, vd 60^\\circ", ""), F("sides", "Ghi độ dài BC, CA, AB (vd a, b, c)", "")] },
    { id: "unitcircle", group: "Lớp 11", name: "Đường tròn lượng giác", build: unitCircle, fields: [
      F("angle", "Góc (độ)", "60", "number"), F("alpha", "Tên góc", "\\alpha"), F("proj", "Hình chiếu cos, sin", true, "check")] },
    { id: "pyramid", group: "Lớp 11", name: "Hình chóp", build: pyramid, fields: [
      F("base", "Đáy", "vuong", "select", [["vuong", "Hình vuông"], ["chunhat", "Hình chữ nhật"], ["binhhanh", "Hình bình hành"], ["thang", "Hình thang"], ["tamgiac", "Tam giác"]]),
      F("apex", "Đỉnh", "vuongA", "select", [["vuongA", "SA vuông góc với đáy"], ["vuongB", "SB vuông góc với đáy"], ["deu", "Chóp đều (chân đường cao là tâm đáy)"]]),
      F("names", "Tên đỉnh (đỉnh trước rồi tới đáy)", "SABCD"), F("h", "Chiều cao (cm trên hình)", "3.2", "number"), F("diag", "Kẻ hai đường chéo đáy", false, "check")] },
    { id: "prism", group: "Lớp 11", name: "Lăng trụ, hình hộp", build: prism, fields: [
      F("kind", "Loại", "langtru3", "select", [["langtru3", "Lăng trụ tam giác (đứng)"], ["hop", "Hình hộp chữ nhật"], ["lapphuong", "Hình lập phương"]]),
      F("names", "Tên đáy dưới (đáy trên thêm dấu ')", "ABC"), F("h", "Chiều cao (cm trên hình)", "2.8", "number")] },
    { id: "solid", group: "Lớp 12", name: "Hình nón, trụ, cầu", build: solid, fields: [
      F("kind", "Loại", "non", "select", [["non", "Hình nón"], ["tru", "Hình trụ"], ["cau", "Mặt cầu"]]),
      F("r", "Bán kính (cm trên hình)", "1.6", "number"), F("h", "Chiều cao", "3", "number")] },
    { id: "oxyz", group: "Lớp 12", name: "Hệ trục Oxyz", build: oxyz, fields: [
      F("points", "Các điểm, vd M(2;3;2)", "M(2;3;2)"), F("proj", "Kẻ hình chiếu", true, "check"), F("len", "Độ dài trục", "3.2", "number")] },
    { id: "numberline", group: "Bảng & đồ thị", name: "Trục số (tập nghiệm)", build: numberLine, fields: [
      F("set", "Tập, vd (-oo;2] ∪ (5;+oo) hoặc [1;4)", "(-oo;-1] ∪ (2;+oo)")] },
    { id: "bar", group: "Lớp 10", name: "Biểu đồ cột (thống kê)", build: barChart, fields: [
      F("labels", "Nhãn các cột", "5, 6, 7, 8, 9, 10"), F("values", "Giá trị", "2, 5, 9, 12, 7, 3"),
      F("xlabel", "Tên trục ngang", "Điểm"), F("ylabel", "Tên trục đứng", "Số học sinh")] },
    { id: "free", group: "Khác", name: "Mã TikZ tự do", build: (p) => p.code || "\\draw (0,0) circle (1);", fields: [F("code", "Mã TikZ (bên trong tikzpicture hoặc cả tikzpicture)", "\\draw (0,0) circle (1);", "area")] },
  ];
  function build(id, params) {
    const t = TEMPLATES.find((x) => x.id === id);
    if (!t) throw new Error("Không có mẫu " + id);
    const p = {};
    for (const f of t.fields) p[f.key] = params && params[f.key] !== undefined ? params[f.key] : f.def;
    let body = t.build(p);
    if (!/\\begin\{tikzpicture\}/.test(body)) body = `\\begin{tikzpicture}\n${body}\n\\end{tikzpicture}`;
    return body;
  }
  return { TEMPLATES, build, doc, PREAMBLE };
})();

;

  // ===================== HẾT PHẦN TRÍCH TỪ MathDoc.html =====================

  const MD_PREVIEW_CSS = "math{font-family:\"STIX Two Math\",\"Cambria Math\",\"Latin Modern Math\",math}mi,mn,mtext,mo:not([stretchy=\"true\"]):not([largeop]){font-family:\"Times New Roman\",\"Liberation Serif\",Times,serif}mi{text-transform:none;font-style:italic}mi[mathvariant=\"normal\"]{font-style:normal}mi[mathvariant=\"bold\"]{font-style:normal;font-weight:700}mi.bb{font-family:\"STIX Two Math\",\"Cambria Math\",\"Latin Modern Math\",math;font-style:normal}math mrow.wh, math mrow.wt { padding-top: 0.32em; background: no-repeat center top / 100% 0.26em; }math mrow.wh.one { padding-left: 0.08em; padding-right: 0.04em; }math mrow.ol { padding-top: 0.1em; background: linear-gradient(#000, #000) no-repeat center top / 100% max(1.1px, 0.055em); }math mrow.ul { padding-bottom: 0.1em; background: linear-gradient(#000, #000) no-repeat center bottom / 100% max(1.1px, 0.055em); }math mrow.va { background: linear-gradient(#000, #000) no-repeat left 0.02em top 0.15em / 100% max(1.1px, 0.06em); }math mrow.vh { padding-top: 0.36em; background: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 8'%3E%3Cpath d='M0 0.6 L10 4 L0 7.4 L2.6 4Z'/%3E%3C/svg%3E\") no-repeat right 0 top 0.055em / 0.3em 0.24em; }math mrow.wh { background-image: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 20' preserveAspectRatio='none'%3E%3Cpath d='M0 17 L50 1 L100 17 L100 19.5 L50 5.5 L0 19.5Z'/%3E%3C/svg%3E\"); }math mrow.wt { background-image: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 20' preserveAspectRatio='none'%3E%3Cpath d='M0 15 C18 0 32 2 50 9 S82 18 100 4 L100 8 C82 22 68 18 50 12 S18 5 0 19Z'/%3E%3C/svg%3E\"); }";
  const MD_NS_WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
  const MD_NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const MD_NS_PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
  const MD_NS_PKG = "http://schemas.microsoft.com/office/2006/xmlPackage";
  const LATEX_PREFIX = "mathdoc-latex:";

  function bytesToBase64(u8) {
    const bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
    if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
    let bin = "";
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const clean = String(b64 || "").replace(/\s+/g, "");
    if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(clean, "base64"));
    const bin = atob(clean);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  function getDOMParser(custom) {
    const P = custom || (typeof DOMParser !== "undefined" ? DOMParser : null);
    if (!P) throw new Error("Thiếu DOMParser");
    return new P();
  }

  function getXMLSerializer(custom) {
    const S = custom || (typeof XMLSerializer !== "undefined" ? XMLSerializer : null);
    if (!S) throw new Error("Thiếu XMLSerializer");
    return new S();
  }

  function parseOmmlXml(ommlStr, DOMParserImpl) {
    const wrapped = `<root xmlns:m="${NS_M}" xmlns:w="${NS_W}">${ommlStr}</root>`;
    const doc = getDOMParser(DOMParserImpl).parseFromString(wrapped, "application/xml");
    const om = doc.getElementsByTagNameNS(NS_M, "oMath")[0];
    if (!om) throw new Error("Không đọc được OMML");
    return om;
  }

  // Chuyển LaTeX -> DOM m:oMath đã áp kiểu MathType (Times New Roman, cỡ 13pt = 26 half-pt)
  function latexToStyledOmml(latex, opts) {
    opts = opts || {};
    const font = opts.font || "Times New Roman";
    const pt = opts.pt || 13;
    const sz = Math.round(pt * 2);
    const raw = latexToOmml(latex);
    const om = parseOmmlXml(raw, opts.DOMParserImpl);
    toMathTypeStyle(om, font, { sz });
    return om;
  }

  // Chuyển LaTeX -> trọn bộ { omml, mml, mtef, ole }
  function latexToMathTypeData(latex, opts) {
    const om = latexToStyledOmml(latex, opts);
    const mml = tightenMml(ommlToMathml(om));
    const mtef = ommlToMtef(om);
    const ole = buildMathTypeOle(mtef);
    return {
      om,
      omml: getXMLSerializer(opts && opts.XMLSerializerImpl).serializeToString(om),
      mml,
      mtef,
      ole,
    };
  }

  // Đọc ngược dữ liệu OLE (.bin) -> LaTeX
  function oleBytesToLatex(oleBytes, opts) {
    const mtef = oleToMtef(oleBytes);
    const parsed = mtefParse(mtef);
    const { xml } = mtefToOmml(parsed);
    const om = parseOmmlXml(xml, opts && opts.DOMParserImpl);
    const latex = ommlToLatex(om);
    return { mtef, omml: xml, latex };
  }

  function attrEsc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function uid() {
    return String(Date.now() % 1000000) + String(Math.floor(Math.random() * 1000)).padStart(3, "0");
  }

  // Dựng Flat OPC (<pkg:package>) chứa đối tượng MathType thật (w:object + v:shape + o:OLEObject + .bin + .png)
  // Dùng cho Office.js range.insertOoxml(...)
  function buildMathTypeFlatOpc(opts) {
    const {
      oleBytes,
      pngBytes,
      widthPt,
      heightPt,
      descentPt = 0,
      latex = "",
      display = false,
      idSuffix = uid(),
    } = opts;
    const oleB64 = bytesToBase64(oleBytes);
    const pngB64 = bytesToBase64(pngBytes);
    const iRid = "rIdMDi1";
    const oRid = "rIdMDo1";
    const sid = "_x0000_i" + idSuffix;
    const objId = "_18" + idSuffix.padStart(8, "0");
    const w = Number(widthPt).toFixed(2);
    const h = Number(heightPt).toFixed(2);
    const dxa = Math.max(1, Math.round(Number(widthPt) * 20));
    const dya = Math.max(1, Math.round(Number(heightPt) * 20));
    const posVal = display ? 0 : -Math.round(Math.max(0, Number(descentPt)) * 2);
    const altAttr = latex ? ` alt="${attrEsc(LATEX_PREFIX + latex)}"` : "";
    const pPr = display ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : "";
    const rPr = posVal !== 0 ? `<w:rPr><w:position w:val="${posVal}"/></w:rPr>` : "";

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<?mso-application progid="Word.Document"?>
<pkg:package xmlns:pkg="${MD_NS_PKG}">
  <pkg:part pkg:name="/_rels/.rels" pkg:contentType="application/vnd.openxmlformats-package.relationships+xml" pkg:padding="512">
    <pkg:xmlData>
      <Relationships xmlns="${NS_PR}">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
      </Relationships>
    </pkg:xmlData>
  </pkg:part>
  <pkg:part pkg:name="/word/_rels/document.xml.rels" pkg:contentType="application/vnd.openxmlformats-package.relationships+xml" pkg:padding="256">
    <pkg:xmlData>
      <Relationships xmlns="${NS_PR}">
        <Relationship Id="${iRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/imageMD1.png"/>
        <Relationship Id="${oRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="embeddings/oleObjectMD1.bin"/>
      </Relationships>
    </pkg:xmlData>
  </pkg:part>
  <pkg:part pkg:name="/word/document.xml" pkg:contentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml">
    <pkg:xmlData>
      <w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:v="${NS_V}" xmlns:o="${NS_O}">
        <w:body>
          <w:p>${pPr}<w:r>${rPr}<w:object w:dxaOrig="${dxa}" w:dyaOrig="${dya}">${MT_SHAPETYPE}<v:shape id="${sid}" type="#_x0000_t75" style="width:${w}pt;height:${h}pt"${altAttr} o:ole=""><v:imagedata r:id="${iRid}" o:title=""/></v:shape><o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="${sid}" DrawAspect="Content" ObjectID="${objId}" r:id="${oRid}"/></w:object></w:r></w:p>
        </w:body>
      </w:document>
    </pkg:xmlData>
  </pkg:part>
  <pkg:part pkg:name="/word/media/imageMD1.png" pkg:contentType="image/png" pkg:compression="store">
    <pkg:binaryData>${pngB64}</pkg:binaryData>
  </pkg:part>
  <pkg:part pkg:name="/word/embeddings/oleObjectMD1.bin" pkg:contentType="application/vnd.openxmlformats-officedocument.oleObject" pkg:compression="store">
    <pkg:binaryData>${oleB64}</pkg:binaryData>
  </pkg:part>
</pkg:package>`;
  }

  // Dựng Flat OPC dự phòng: ảnh PNG chuẩn DrawingML (<w:drawing>) + căn dòng (<w:position>) + LaTeX trong descr
  function buildImageFlatOpc(opts) {
    const {
      pngBytes,
      widthPt,
      heightPt,
      descentPt = 0,
      latex = "",
      display = false,
      docPrId = 1001,
    } = opts;
    const pngB64 = bytesToBase64(pngBytes);
    const iRid = "rIdMDi1";
    const cx = Math.max(1, Math.round(Number(widthPt) * 12700)); // 1 pt = 12700 EMU
    const cy = Math.max(1, Math.round(Number(heightPt) * 12700));
    const posVal = display ? 0 : -Math.round(Math.max(0, Number(descentPt)) * 2);
    const descr = attrEsc(latex ? LATEX_PREFIX + latex : "MathDoc formula");
    const pPr = display ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : "";
    const rPr = posVal !== 0 ? `<w:rPr><w:position w:val="${posVal}"/></w:rPr>` : "";

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<?mso-application progid="Word.Document"?>
<pkg:package xmlns:pkg="${MD_NS_PKG}">
  <pkg:part pkg:name="/_rels/.rels" pkg:contentType="application/vnd.openxmlformats-package.relationships+xml" pkg:padding="512">
    <pkg:xmlData>
      <Relationships xmlns="${NS_PR}">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
      </Relationships>
    </pkg:xmlData>
  </pkg:part>
  <pkg:part pkg:name="/word/_rels/document.xml.rels" pkg:contentType="application/vnd.openxmlformats-package.relationships+xml" pkg:padding="256">
    <pkg:xmlData>
      <Relationships xmlns="${NS_PR}">
        <Relationship Id="${iRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/imageMD1.png"/>
      </Relationships>
    </pkg:xmlData>
  </pkg:part>
  <pkg:part pkg:name="/word/document.xml" pkg:contentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml">
    <pkg:xmlData>
      <w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${MD_NS_WP}" xmlns:a="${MD_NS_A}" xmlns:pic="${MD_NS_PIC}">
        <w:body>
          <w:p>${pPr}<w:r>${rPr}<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="MathDocEquation" descr="${descr}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="imageMD1.png" descr="${descr}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${iRid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
        </w:body>
      </w:document>
    </pkg:xmlData>
  </pkg:part>
  <pkg:part pkg:name="/word/media/imageMD1.png" pkg:contentType="image/png" pkg:compression="store">
    <pkg:binaryData>${pngB64}</pkg:binaryData>
  </pkg:part>
</pkg:package>`;
  }

  // Đọc công thức từ Flat OPC trả về bởi Office.js range.getOoxml()
  // Thứ tự ưu tiên:
  //   1. Thuộc tính alt/descr có tiền tố "mathdoc-latex:" (giữ nguyên LaTeX gốc không mất chi tiết)
  //   2. Nhúng OLE MathType (o:OLEObject -> pkg:part binaryData -> oleToMtef -> mtefParse -> mtefToOmml -> ommlToLatex)
  //   3. Word Equation (m:oMath -> ommlToLatex)
  function extractFormulaFromFlatOpc(ooxmlStr, opts) {
    const doc = getDOMParser(opts && opts.DOMParserImpl).parseFromString(ooxmlStr, "application/xml");
    const parts = Array.from(doc.getElementsByTagNameNS(MD_NS_PKG, "part"));
    const partByName = new Map();
    for (const pt of parts) {
      const nm = pt.getAttributeNS(MD_NS_PKG, "name") || pt.getAttribute("pkg:name") || pt.getAttribute("name") || "";
      partByName.set(nm.toLowerCase(), pt);
    }

    const docPart = partByName.get("/word/document.xml");
    const bodyRoot = docPart || doc.documentElement;

    // Kiểm tra có phải công thức riêng dòng (đoạn căn giữa và không có chữ ngoài công thức)
    let isDisplay = false;
    const firstP = bodyRoot.getElementsByTagNameNS(NS_W, "p")[0];
    if (firstP) {
      const jc = firstP.getElementsByTagNameNS(NS_W, "jc")[0];
      const jcVal = jc && (jc.getAttributeNS(NS_W, "val") || jc.getAttribute("w:val"));
      if (jcVal === "center") isDisplay = true;
    }

    // 1. Tìm LaTeX lưu trong v:shape/@alt hoặc wp:docPr/@descr / pic:cNvPr/@descr
    const shapes = Array.from(bodyRoot.getElementsByTagNameNS(NS_V, "shape"));
    for (const sh of shapes) {
      const alt = sh.getAttribute("alt") || "";
      if (alt.startsWith(LATEX_PREFIX)) {
        return { source: "alt-vml", latex: alt.slice(LATEX_PREFIX.length), isDisplay };
      }
    }
    const docPrs = [
      ...Array.from(bodyRoot.getElementsByTagNameNS(MD_NS_WP, "docPr")),
      ...Array.from(bodyRoot.getElementsByTagNameNS(MD_NS_PIC, "cNvPr")),
    ];
    for (const dp of docPrs) {
      const descr = dp.getAttribute("descr") || "";
      if (descr.startsWith(LATEX_PREFIX)) {
        return { source: "alt-drawing", latex: descr.slice(LATEX_PREFIX.length), isDisplay };
      }
    }

    // 2. Tìm đối tượng OLE MathType (o:OLEObject)
    const oles = Array.from(bodyRoot.getElementsByTagNameNS(NS_O, "OLEObject"));
    if (oles.length) {
      const relsPart = partByName.get("/word/_rels/document.xml.rels");
      const relMap = new Map();
      if (relsPart) {
        for (const r of Array.from(relsPart.getElementsByTagNameNS(NS_PR, "Relationship"))) {
          relMap.set(r.getAttribute("Id"), r.getAttribute("Target"));
        }
      }
      for (const ole of oles) {
        const rid = ole.getAttributeNS(NS_R, "id") || ole.getAttribute("r:id");
        const target = relMap.get(rid);
        if (!target) continue;
        const norm = (target.startsWith("/") ? target : "/word/" + target).toLowerCase();
        const binPart = partByName.get(norm);
        if (!binPart) continue;
        const binEl = binPart.getElementsByTagNameNS(MD_NS_PKG, "binaryData")[0];
        if (!binEl || !binEl.textContent) continue;
        const bytes = base64ToBytes(binEl.textContent);
        const res = oleBytesToLatex(bytes, opts);
        return { source: "ole", latex: res.latex, isDisplay };
      }
    }

    // 3. Tìm Word Equation (m:oMath)
    const oMaths = Array.from(bodyRoot.getElementsByTagNameNS(NS_M, "oMath"));
    if (oMaths.length) {
      const om = oMaths[0];
      const inPara = om.parentNode && om.parentNode.localName === "oMathPara";
      return { source: "omml", latex: ommlToLatex(om), isDisplay: isDisplay || inPara };
    }

    return null;
  }

  // Phân tích kết quả đọc lại từ Word sau khi chèn thử OLE (dùng cho trang spike kiểm chứng)
  function inspectOoxmlForOle(ooxmlStr, opts) {
    const doc = getDOMParser(opts && opts.DOMParserImpl).parseFromString(ooxmlStr, "application/xml");
    const parts = Array.from(doc.getElementsByTagNameNS(MD_NS_PKG, "part"));
    const partNames = parts.map((p) => p.getAttributeNS(MD_NS_PKG, "name") || p.getAttribute("pkg:name") || "");
    const hasObject = doc.getElementsByTagNameNS(NS_W, "object").length > 0;
    const hasShape = doc.getElementsByTagNameNS(NS_V, "shape").length > 0;
    const hasImageData = doc.getElementsByTagNameNS(NS_V, "imagedata").length > 0;
    const oles = Array.from(doc.getElementsByTagNameNS(NS_O, "OLEObject"));
    const hasOleEl = oles.length > 0;
    const progIds = oles.map((o) => o.getAttribute("ProgID") || "");
    const hasOlePart = partNames.some((n) => /embeddings\/.*\.bin$/i.test(n));
    const hasImgPart = partNames.some((n) => /media\/.*\.(png|wmf|emf|jpe?g)$/i.test(n));
    let roundTripLatex = null;
    let roundTripError = null;
    try {
      const extracted = extractFormulaFromFlatOpc(ooxmlStr, opts);
      roundTripLatex = extracted ? extracted.latex : null;
    } catch (e) {
      roundTripError = e.message;
    }
    return {
      ok: hasObject && hasShape && hasImageData && hasOleEl && hasOlePart && hasImgPart,
      hasObject,
      hasShape,
      hasImageData,
      hasOleEl,
      progIds,
      hasOlePart,
      hasImgPart,
      partNames,
      roundTripLatex,
      roundTripError,
    };
  }

  return {
    NS_M,
    NS_W,
    NS_R,
    NS_V,
    NS_O,
    NS_PR,
    NS_WP: MD_NS_WP,
    NS_A: MD_NS_A,
    NS_PIC: MD_NS_PIC,
    NS_PKG: MD_NS_PKG,
    MT_TPL,
    MT_SHAPETYPE,
    PREVIEW_CSS: MD_PREVIEW_CSS,
    LATEX_PREFIX,
    kids,
    mkid,
    mval,
    onOff,
    runInfo,
    xesc,
    hesc,
    b64bytes,
    bytesToBase64,
    base64ToBytes,
    latexToOmml,
    toMathTypeStyle,
    setMathSize,
    inlineFracSize,
    mathBaseSzEl,
    ommlToMtef,
    mtefPrefsWithSize,
    buildMathTypeOle,
    cfbWrite,
    cfbReadStream,
    oleToMtef,
    mtefParse,
    mtefToOmml,
    ommlToLatex,
    ommlToMathml,
    tightenMml,
    parseOmmlXml,
    latexToStyledOmml,
    latexToMathTypeData,
    oleBytesToLatex,
    buildMathTypeFlatOpc,
    buildImageFlatOpc,
    extractFormulaFromFlatOpc,
    inspectOoxmlForOle,
  };
});
