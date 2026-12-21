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

  function latexOfObject(o) {
    if (o.ole && /^Equation\.(DSMT|3)/i.test(o.progId || "Equation.DSMT4")) {
      try {
        return { latex: MathDocCore.oleBytesToLatex(MathDocCore.base64ToBytes(o.ole)).latex, source: "ole" };
      } catch (e) { /* thử mô tả */ }
    }
    if (o.alt.startsWith(LATEX_PREFIX)) return { latex: o.alt.slice(LATEX_PREFIX.length), source: "alt" };
    return null;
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
    if (oms.length) return { latex: MathDocCore.ommlToLatex(oms[0]), source: "omml", kind: "omml" };

    const parPkg = parsePkg(parX);
    const objs = oleObjects(parPkg);
    const selObjs = oleObjects(selPkg);
    // (Windows) vùng chọn có sẵn OLE
    if (selObjs.length && selObjs[0].ole) {
      const r = latexOfObject(selObjs[0]);
      if (r) return { ...r, kind: "ole" };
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
      if (r) return { ...r, kind: "ole" };
      return { error: "Đối tượng đang chọn không phải công thức MathType (hoặc dữ liệu không đọc được)." };
    }
    // ảnh MathDoc dự phòng (DrawingML) có LaTeX trong mô tả
    const f = MathDocCore.extractFormulaFromFlatOpc(selX);
    if (f && f.latex) return { latex: f.latex, source: f.source, kind: "image" };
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

  root.MathDocWord = { readSelected, selectionIsFormula, parsePkg, oleObjects };
})(typeof globalThis !== "undefined" ? globalThis : this);
