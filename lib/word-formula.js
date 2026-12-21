/* global Word, MathDocCore */
// Tìm công thức đang chọn trong Word và đọc ra LaTeX.
//
// Word cho Mac: getSelection().getOoxml() trên một đối tượng MathType chỉ trả về ẢNH của nó (không có OLE).
// Đọc cả ĐOẠN VĂN chứa vùng chọn thì Word trả đủ <w:object> + embeddings/oleObject*.bin.
// Vì vậy: đọc vùng chọn (để biết ảnh nào đang chọn) + đọc đoạn văn (để lấy dữ liệu MathType),
// ghép đúng đối tượng theo ảnh, hoặc theo số đối tượng đứng trước con trỏ.

(function (root) {
  "use strict";

  const NS = {
    pkg: "http://schemas.microsoft.com/office/2006/xmlPackage",
    w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    v: "urn:schemas-microsoft-com:vml",
    o: "urn:schemas-microsoft-com:office:office",
    r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    pr: "http://schemas.openxmlformats.org/package/2006/relationships",
    m: "http://schemas.openxmlformats.org/officeDocument/2006/math",
    a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  };
  const LATEX_PREFIX = "mathdoc-latex:";

  function parsePkg(xml) {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const parts = new Map();
    for (const p of Array.from(doc.getElementsByTagNameNS(NS.pkg, "part"))) {
      parts.set((p.getAttributeNS(NS.pkg, "name") || p.getAttribute("pkg:name") || "").toLowerCase(), p);
    }
    const docPart = parts.get("/word/document.xml");
    const body = docPart || doc.documentElement;
    const rels = new Map();
    const relsPart = parts.get("/word/_rels/document.xml.rels");
    if (relsPart) for (const r of Array.from(relsPart.getElementsByTagNameNS(NS.pr, "Relationship"))) rels.set(r.getAttribute("Id"), r.getAttribute("Target"));
    const partData = (rid) => {
      const t = rels.get(rid);
      if (!t) return null;
      const p = parts.get((t.startsWith("/") ? t : "/word/" + t).toLowerCase());
      const b = p && p.getElementsByTagNameNS(NS.pkg, "binaryData")[0];
      return b ? b.textContent.replace(/\s+/g, "") : null;
    };
    return { doc, body, partData };
  }

  // Các đối tượng MathType trong một gói: [{ img (base64), ole (base64), alt, progId }]
  function oleObjects(pkg) {
    return Array.from(pkg.body.getElementsByTagNameNS(NS.w, "object")).map((obj) => {
      const shape = obj.getElementsByTagNameNS(NS.v, "shape")[0];
      const imd = obj.getElementsByTagNameNS(NS.v, "imagedata")[0];
      const ole = obj.getElementsByTagNameNS(NS.o, "OLEObject")[0];
      const rid = (el) => el && (el.getAttributeNS(NS.r, "id") || el.getAttribute("r:id"));
      return {
        img: imd ? pkg.partData(rid(imd)) : null,
        ole: ole ? pkg.partData(rid(ole)) : null,
        progId: ole ? ole.getAttribute("ProgID") || "" : "",
        alt: (shape && shape.getAttribute("alt")) || "",
      };
    });
  }

  // Ảnh trong vùng chọn (Word trả ảnh của đối tượng): base64 + mô tả
  function selectionImage(pkg) {
    const imd = pkg.body.getElementsByTagNameNS(NS.v, "imagedata")[0];
    if (imd) {
      const shape = imd.parentNode;
      return { img: pkg.partData(imd.getAttributeNS(NS.r, "id") || imd.getAttribute("r:id")), alt: (shape && shape.getAttribute && shape.getAttribute("alt")) || "" };
    }
    const blip = pkg.body.getElementsByTagNameNS(NS.a, "blip")[0];
    if (blip) return { img: pkg.partData(blip.getAttributeNS(NS.r, "embed") || blip.getAttribute("r:embed")), alt: "" };
    return null;
  }

  // Cỡ chữ "Full" của MathType (pt) đọc từ bản ghi EQN_PREFS trong MTEF; không thấy thì null
  function mtefFullPt(mtef) {
    if (!mtef || mtef.length < 10) return null;
    let p = 5;
    while (p < mtef.length && mtef[p] !== 0) p++; // tên ứng dụng (chuỗi kết thúc 0)
    p += 2; // bỏ byte 0 và byte tuỳ chọn
    // EQN_PREFS (0x12) đứng sau các bản ghi ENCODING_DEF / FONT_DEF: 0x12, tuỳ chọn 0, số cỡ, rồi mảng nibble (đơn vị, chữ số…)
    for (let k = p; k < Math.min(p + 800, mtef.length - 3); k++) {
      if (mtef[k] !== 0x12 || mtef[k + 1] !== 0 || mtef[k + 2] < 3 || mtef[k + 2] > 20 || (mtef[k + 3] >> 4) > 4) continue;
      const nib = [];
      for (let j = k + 3; j < mtef.length && nib.length < 40; j++) nib.push(mtef[j] >> 4, mtef[j] & 15);
      const end = nib.indexOf(15);
      if (end < 2) return null;
      const unit = nib[0];
      const v = parseFloat(nib.slice(1, end).map((x) => (x === 10 ? "." : String(x))).join(""));
      if (!isFinite(v) || v <= 0) return null;
      const pt = unit === 2 ? v : unit === 0 ? v * 72 : unit === 1 ? (v * 72) / 2.54 : unit === 3 ? v * 12 : null;
      return pt && pt >= 6 && pt <= 48 ? Math.round(pt * 2) / 2 : null;
    }
    return null;
  }

  function latexOfObject(o) {
    if (o.ole && /^Equation\.(DSMT|3)/i.test(o.progId || "Equation.DSMT4")) {
      try {
        const r = MathDocCore.oleBytesToLatex(MathDocCore.base64ToBytes(o.ole));
        return { latex: r.latex, source: "ole", sizePt: mtefFullPt(r.mtef) };
      } catch (e) { /* thử mô tả */ }
    }
    if (o.alt.startsWith(LATEX_PREFIX)) return { latex: o.alt.slice(LATEX_PREFIX.length), source: "alt" };
    return null;
  }

  // Cỡ chữ (pt) phổ biến nhất của phần chữ thường (không tính công thức) trong một gói Flat OPC; không có thì
  // lấy cỡ của kiểu Normal / mặc định của văn bản. Trả null nếu không xác định được.
  function textSizeFromOoxml(xml) {
    const pkg = typeof xml === "string" ? parsePkg(xml) : xml;
    const tally = new Map();
    for (const r of Array.from(pkg.body.getElementsByTagNameNS(NS.w, "r"))) {
      if (r.namespaceURI !== NS.w) continue;
      let inMath = false;
      for (let e = r.parentNode; e; e = e.parentNode) if (e.namespaceURI === NS.m) { inMath = true; break; }
      if (inMath) continue;
      const txt = Array.from(r.getElementsByTagNameNS(NS.w, "t")).map((t) => t.textContent).join("").trim();
      if (!txt) continue;
      const rpr = Array.from(r.childNodes).find((k) => k.localName === "rPr");
      const sz = rpr && Array.from(rpr.childNodes).find((k) => k.localName === "sz");
      const v = sz ? +(sz.getAttributeNS(NS.w, "val") || sz.getAttribute("w:val")) / 2 : 0;
      tally.set(v, (tally.get(v) || 0) + txt.length);
    }
    let best = 0, bestN = -1;
    for (const [v, n] of tally) if (v && n > bestN) { best = v; bestN = n; }
    if (best) return best;
    // cỡ theo kiểu chữ: Normal, rồi mặc định của văn bản
    const doc = pkg.doc;
    const stylesPart = Array.from(doc.getElementsByTagNameNS(NS.pkg, "part")).find((p) => /\/word\/styles\.xml$/i.test(p.getAttributeNS(NS.pkg, "name") || p.getAttribute("pkg:name") || ""));
    if (stylesPart) {
      const szOf = (el) => { const sz = el && el.getElementsByTagNameNS(NS.w, "sz")[0]; return sz ? +(sz.getAttributeNS(NS.w, "val") || sz.getAttribute("w:val")) / 2 : 0; };
      const normal = Array.from(stylesPart.getElementsByTagNameNS(NS.w, "style")).find((st) => (st.getAttributeNS(NS.w, "styleId") || st.getAttribute("w:styleId")) === "Normal");
      const v = szOf(normal && Array.from(normal.childNodes).find((k) => k.localName === "rPr")) || szOf(stylesPart.getElementsByTagNameNS(NS.w, "rPrDefault")[0]);
      if (v) return v;
    }
    return null;
  }

  // Cỡ chữ ở chỗ con trỏ (để công thức mới khớp với chữ xung quanh)
  async function cursorTextSize() {
    let size = null, parX = "";
    await Word.run(async (context) => {
      const sel = context.document.getSelection();
      sel.load("font/size");
      const px = sel.paragraphs.getFirst().getOoxml();
      await context.sync();
      size = sel.font.size;
      parX = px.value;
    });
    // ưu tiên cỡ của phần chữ trong đoạn (ở cuối đoạn, Word báo cỡ của dấu xuống dòng — thường khác chữ)
    return textSizeFromOoxml(parX) || (typeof size === "number" && size > 0 ? size : null);
  }

  // Đọc công thức đang chọn. Trả { latex, source, kind: "ole" | "omml" | "image" } hoặc { error }
  async function readSelected() {
    let selX = "", parX = "", beforeX = null;
    await Word.run(async (context) => {
      const sel = context.document.getSelection();
      const r1 = sel.getOoxml(), r2 = sel.paragraphs.getFirst().getOoxml();
      await context.sync();
      selX = r1.value; parX = r2.value;
    });
    // đoạn từ đầu đoạn văn tới vùng chọn (để đếm số đối tượng đứng trước); lỗi thì bỏ qua
    try {
      await Word.run(async (context) => {
        const sel = context.document.getSelection();
        const r3 = sel.paragraphs.getFirst().getRange("Start").expandTo(sel.getRange("Start")).getOoxml();
        await context.sync();
        beforeX = r3.value;
      });
    } catch (_) { beforeX = null; }

    const selPkg = parsePkg(selX);
    // Word Equation trong vùng chọn
    const oms = selPkg.body.getElementsByTagNameNS(NS.m, "oMath");
    const parPkg = parsePkg(parX);
    const textPt = textSizeFromOoxml(parPkg);
    if (oms.length) return { latex: MathDocCore.ommlToLatex(oms[0]), source: "omml", kind: "omml", textPt };

    const objs = oleObjects(parPkg);
    const selObjs = oleObjects(selPkg);
    // (Windows) vùng chọn có sẵn OLE
    if (selObjs.length && selObjs[0].ole) {
      const r = latexOfObject(selObjs[0]);
      if (r) return { ...r, kind: "ole", textPt };
    }
    const si = selectionImage(selPkg);
    if (!si) return { error: "Chưa chọn công thức. Hãy bấm một lần vào công thức MathType (hoặc bôi đen công thức Equation) rồi bấm Sửa." };

    let target = null;
    if (si.img) target = objs.find((o) => o.img && o.img === si.img) || null;
    if (!target && beforeX) {
      const idx = oleObjects(parsePkg(beforeX)).length; // số đối tượng đứng trước vùng chọn
      if (objs[idx]) target = objs[idx];
    }
    if (!target && objs.length === 1) target = objs[0];
    if (target) {
      const r = latexOfObject(target);
      if (r) return { ...r, kind: "ole", textPt };
      return { error: "Đối tượng đang chọn không phải công thức MathType (hoặc dữ liệu không đọc được)." };
    }
    // ảnh MathDoc dự phòng (DrawingML) có LaTeX trong mô tả
    const f = MathDocCore.extractFormulaFromFlatOpc(selX);
    if (f && f.latex) return { latex: f.latex, source: f.source, kind: "image", textPt };
    return { error: "Không xác định được công thức đang chọn. Hãy bấm đúng vào công thức rồi thử lại." };
  }

  // Vùng chọn hiện tại có phải một công thức (để thay khi Cập nhật) không
  async function selectionIsFormula() {
    let x = "";
    await Word.run(async (context) => {
      const r = context.document.getSelection().getOoxml();
      await context.sync();
      x = r.value;
    });
    const pkg = parsePkg(x);
    const text = Array.from(pkg.body.getElementsByTagNameNS(NS.w, "t")).map((t) => t.textContent).join("").trim();
    const hasEq = pkg.body.getElementsByTagNameNS(NS.m, "oMath").length > 0;
    return !!(selectionImage(pkg) || hasEq) && !text;
  }

  // Trong một gói Flat OPC (một đoạn văn): thay mọi đối tượng MathType bằng công thức m:oMath tương ứng,
  // để sau đó MathDocConvert.convertFlatOpcEquations dựng lại đối tượng MathType mới (cùng kiểu chữ, cỡ chữ).
  // Trả { xml, count, failed }
  function mathTypeToOmml(xml) {
    const pkg = parsePkg(xml);
    let count = 0, failed = 0;
    const W = 'xmlns:m="' + NS.m + '" xmlns:w="' + NS.w + '"';
    for (const obj of Array.from(pkg.body.getElementsByTagNameNS(NS.w, "object"))) {
      const ole = obj.getElementsByTagNameNS(NS.o, "OLEObject")[0];
      if (!ole || !/^Equation\.(DSMT|3)/i.test(ole.getAttribute("ProgID") || "")) continue;
      const run = obj.parentNode;
      if (!run || run.localName !== "r") { failed++; continue; }
      try {
        const b64 = pkg.partData(ole.getAttributeNS(NS.r, "id") || ole.getAttribute("r:id"));
        const mtef = MathDocCore.oleToMtef(MathDocCore.base64ToBytes(b64));
        const { xml: omXml } = MathDocCore.mtefToOmml(MathDocCore.mtefParse(mtef));
        const frag = new DOMParser().parseFromString(`<w ${W}>${omXml}</w>`, "application/xml");
        const om = frag.getElementsByTagNameNS(NS.m, "oMath")[0];
        if (!om) throw new Error("rỗng");
        run.parentNode.replaceChild(pkg.doc.importNode(om, true), run);
        count++;
      } catch (e) { failed++; }
    }
    return { xml: count ? new XMLSerializer().serializeToString(pkg.doc) : xml, count, failed };
  }

  // Từ OOXML của cả thân văn bản: vị trí (theo thứ tự body.paragraphs) các đoạn có đối tượng MathType.
  // Bỏ đoạn trong hộp văn bản (w:txbxContent) và phần dự phòng (mc:Fallback) vì không có trong body.paragraphs.
  // Trả { count: số đoạn đếm được, idx: [vị trí…], objects: tổng số công thức }
  function mathTypeParagraphIndexes(bodyXml) {
    const pkg = parsePkg(bodyXml);
    const inSkip = (el) => { for (let e = el.parentNode; e; e = e.parentNode) { if (e.localName === "txbxContent" || e.localName === "Fallback") return true; } return false; };
    const ps = Array.from(pkg.body.getElementsByTagNameNS(NS.w, "p")).filter((p) => !inSkip(p));
    const idx = []; let objects = 0;
    ps.forEach((p, i) => {
      const n = Array.from(p.getElementsByTagNameNS(NS.o, "OLEObject")).filter((o) => /^Equation\.(DSMT|3)/i.test(o.getAttribute("ProgID") || "")).length;
      if (n) { idx.push(i); objects += n; }
    });
    return { count: ps.length, idx, objects };
  }

  root.MathDocWord = { mathTypeParagraphIndexes, textSizeFromOoxml, cursorTextSize, readSelected, selectionIsFormula, parsePkg, oleObjects, mtefFullPt, mathTypeToOmml };
})(typeof globalThis !== "undefined" ? globalThis : this);
