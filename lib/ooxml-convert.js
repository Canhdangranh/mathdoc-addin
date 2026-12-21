/* global MathDocCore */
// Chuyển mọi Word Equation (<m:oMath> / <m:oMathPara>) trong một chuỗi Flat OPC (từ Word getOoxml)
// sang đối tượng MathType (OLE) hoặc ảnh PNG dự phòng (DrawingML), giữ nguyên chữ và định dạng đoạn.

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./mathdoc-core.js"));
  } else {
    root.MathDocConvert = factory(root.MathDocCore);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Core) {
  "use strict";

  const XMLNS = "http://www.w3.org/2000/xmlns/";
  const REL_BASE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

  function attrEsc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function nextFreeRid(relsEl, prefix, startIdx) {
    const used = new Set(
      Array.from(relsEl.getElementsByTagNameNS(Core.NS_PR, "Relationship")).map((r) => r.getAttribute("Id"))
    );
    let n = startIdx || 1;
    while (used.has(prefix + n)) n++;
    return { rid: prefix + n, next: n + 1 };
  }

  function ensurePart(pkgDoc, name, contentType, isBinary) {
    const parts = Array.from(pkgDoc.getElementsByTagNameNS(Core.NS_PKG, "part"));
    const found = parts.find(
      (p) => (p.getAttributeNS(Core.NS_PKG, "name") || p.getAttribute("pkg:name") || "").toLowerCase() === name.toLowerCase()
    );
    if (found) return found;
    const pt = pkgDoc.createElementNS(Core.NS_PKG, "pkg:part");
    pt.setAttributeNS(Core.NS_PKG, "pkg:name", name);
    pt.setAttributeNS(Core.NS_PKG, "pkg:contentType", contentType);
    if (isBinary) pt.setAttributeNS(Core.NS_PKG, "pkg:compression", "store");
    pkgDoc.documentElement.appendChild(pt);
    return pt;
  }

  function ensureDocRels(pkgDoc) {
    const pt = ensurePart(
      pkgDoc,
      "/word/_rels/document.xml.rels",
      "application/vnd.openxmlformats-package.relationships+xml",
      false
    );
    let xmlData = pt.getElementsByTagNameNS(Core.NS_PKG, "xmlData")[0];
    if (!xmlData) {
      xmlData = pkgDoc.createElementNS(Core.NS_PKG, "pkg:xmlData");
      pt.appendChild(xmlData);
    }
    let rels = xmlData.getElementsByTagNameNS(Core.NS_PR, "Relationships")[0];
    if (!rels) {
      rels = pkgDoc.createElementNS(Core.NS_PR, "Relationships");
      xmlData.appendChild(rels);
    }
    return rels;
  }

  // convertFlatOpcEquations(ooxmlStr, { mode: "ole"|"image", pt: 13, renderBatch, DOMParserImpl, XMLSerializerImpl })
  // Trả về { changed, count, failed, ooxml }
  async function convertFlatOpcEquations(ooxmlStr, opts) {
    opts = opts || {};
    const mode = opts.mode === "image" ? "image" : "ole";
    const pt = opts.pt || 13;
    const ParserCtor = opts.DOMParserImpl || (typeof DOMParser !== "undefined" ? DOMParser : null);
    const SerCtor = opts.XMLSerializerImpl || (typeof XMLSerializer !== "undefined" ? XMLSerializer : null);
    if (!ParserCtor || !SerCtor) throw new Error("Thiếu DOMParser/XMLSerializer");

    const parser = new ParserCtor();
    const pkgDoc = parser.parseFromString(ooxmlStr, "application/xml");
    const parts = Array.from(pkgDoc.getElementsByTagNameNS(Core.NS_PKG, "part"));
    const docPart = parts.find(
      (p) => (p.getAttributeNS(Core.NS_PKG, "name") || p.getAttribute("pkg:name") || "").toLowerCase() === "/word/document.xml"
    );
    if (!docPart) return { changed: false, count: 0, failed: 0, ooxml: ooxmlStr };

    const wDoc = docPart.getElementsByTagNameNS(Core.NS_W, "document")[0];
    const body = wDoc && wDoc.getElementsByTagNameNS(Core.NS_W, "body")[0];
    if (!body) return { changed: false, count: 0, failed: 0, ooxml: ooxmlStr };

    // Kiểm tra nhanh có m:oMath không
    if (!body.getElementsByTagNameNS(Core.NS_M, "oMath").length) {
      return { changed: false, count: 0, failed: 0, ooxml: ooxmlStr };
    }

    // Gỡ m:oMathPara giống toMathTypeObjects trong MathDoc.html
    for (const mp of Array.from(body.getElementsByTagNameNS(Core.NS_M, "oMathPara"))) {
      const p = mp.parentNode;
      if (p && p.localName === "p") {
        const others = Core.kids(p).filter(
          (k) => k !== mp && !(k.namespaceURI === Core.NS_W && ["pPr", "bookmarkStart", "bookmarkEnd", "proofErr"].includes(k.localName))
        );
        const hasText = others.some(
          (k) => (k.textContent || "").trim() || k.getElementsByTagNameNS(Core.NS_W, "drawing").length || k.getElementsByTagNameNS(Core.NS_W, "object").length
        );
        if (!hasText) {
          let ppr = Core.kids(p).find((k) => k.namespaceURI === Core.NS_W && k.localName === "pPr");
          if (!ppr) {
            ppr = pkgDoc.createElementNS(Core.NS_W, "w:pPr");
            p.insertBefore(ppr, p.firstChild);
          }
          let jc = Core.kids(ppr).find((k) => k.namespaceURI === Core.NS_W && k.localName === "jc");
          if (!jc) {
            jc = pkgDoc.createElementNS(Core.NS_W, "w:jc");
            ppr.appendChild(jc);
          }
          const jcv = Core.mval(mp, "oMathParaPr", "jc", "centerGroup");
          jc.setAttributeNS(Core.NS_W, "w:val", { left: "left", right: "right" }[jcv] || "center");
        }
      }
      const oms = Core.kids(mp).filter((k) => k.localName === "oMath");
      oms.forEach((om, j) => {
        if (j > 0) {
          const br = pkgDoc.createElementNS(Core.NS_W, "w:r");
          br.appendChild(pkgDoc.createElementNS(Core.NS_W, "w:br"));
          mp.parentNode.insertBefore(br, mp);
        }
        mp.parentNode.insertBefore(om, mp);
      });
      mp.parentNode.removeChild(mp);
    }

    const list = Array.from(body.getElementsByTagNameNS(Core.NS_M, "oMath"));
    if (!list.length) return { changed: false, count: 0, failed: 0, ooxml: ooxmlStr };

    // Chuẩn hoá kiểu MathType + cỡ chữ cho từng công thức trước khi dựng ảnh và MTEF
    const latexes = list.map((om) => {
      let lx = "";
      try { lx = Core.ommlToLatex(om); } catch (_) {}
      Core.toMathTypeStyle(om, "Times New Roman", { sz: Math.round(pt * 2) });
      return lx;
    });

    const previews = await opts.renderBatch(list, pt);
    const rels = ensureDocRels(pkgDoc);

    if (mode === "ole") {
      if (!wDoc.getAttributeNS(XMLNS, "v")) wDoc.setAttributeNS(XMLNS, "xmlns:v", Core.NS_V);
      if (!wDoc.getAttributeNS(XMLNS, "o")) wDoc.setAttributeNS(XMLNS, "xmlns:o", Core.NS_O);
      if (!wDoc.getAttributeNS(XMLNS, "r")) wDoc.setAttributeNS(XMLNS, "xmlns:r", Core.NS_R);
    } else {
      if (!wDoc.getAttributeNS(XMLNS, "r")) wDoc.setAttributeNS(XMLNS, "xmlns:r", Core.NS_R);
      if (!wDoc.getAttributeNS(XMLNS, "wp")) wDoc.setAttributeNS(XMLNS, "xmlns:wp", Core.NS_WP);
      if (!wDoc.getAttributeNS(XMLNS, "a")) wDoc.setAttributeNS(XMLNS, "xmlns:a", Core.NS_A);
      if (!wDoc.getAttributeNS(XMLNS, "pic")) wDoc.setAttributeNS(XMLNS, "xmlns:pic", Core.NS_PIC);
    }

    let needShapetype =
      mode === "ole" &&
      !Array.from(wDoc.getElementsByTagNameNS(Core.NS_V, "shapetype")).some((s) => s.getAttribute("id") === "_x0000_t75");

    const stamp = Date.now() % 1000000;
    let rSeq = 1;
    let count = 0;
    let failed = 0;

    for (let i = 0; i < list.length; i++) {
      const om = list[i];
      const pv = previews[i];
      const lx = latexes[i];
      if (!pv || !pv.png) { failed++; continue; }

      let oleBytes = null;
      if (mode === "ole") {
        try {
          oleBytes = Core.buildMathTypeOle(Core.ommlToMtef(om));
        } catch (_) {
          failed++;
          continue;
        }
      }

      const idx = i + 1;
      const imgFile = `media/imageMD_${stamp}_${idx}.png`;
      const imgRidObj = nextFreeRid(rels, "rIdMDi", rSeq);
      rSeq = imgRidObj.next;
      const iRid = imgRidObj.rid;

      const rImg = pkgDoc.createElementNS(Core.NS_PR, "Relationship");
      rImg.setAttribute("Id", iRid);
      rImg.setAttribute("Type", REL_BASE + "image");
      rImg.setAttribute("Target", imgFile);
      rels.appendChild(rImg);

      const imgPart = ensurePart(pkgDoc, "/word/" + imgFile, "image/png", true);
      const imgBin = pkgDoc.createElementNS(Core.NS_PKG, "pkg:binaryData");
      imgBin.textContent = Core.bytesToBase64(pv.png);
      imgPart.appendChild(imgBin);

      const posVal = -Math.round(Math.max(0, pv.descent || 0) * 2);
      const rPr = posVal !== 0 ? `<w:rPr><w:position w:val="${posVal}"/></w:rPr>` : "";
      let runXml = "";

      if (mode === "ole") {
        const oleFile = `embeddings/oleObjectMD_${stamp}_${idx}.bin`;
        const oleRidObj = nextFreeRid(rels, "rIdMDo", rSeq);
        rSeq = oleRidObj.next;
        const oRid = oleRidObj.rid;

        const rOle = pkgDoc.createElementNS(Core.NS_PR, "Relationship");
        rOle.setAttribute("Id", oRid);
        rOle.setAttribute("Type", REL_BASE + "oleObject");
        rOle.setAttribute("Target", oleFile);
        rels.appendChild(rOle);

        const olePart = ensurePart(
          pkgDoc,
          "/word/" + oleFile,
          "application/vnd.openxmlformats-officedocument.oleObject",
          true
        );
        const oleBin = pkgDoc.createElementNS(Core.NS_PKG, "pkg:binaryData");
        oleBin.textContent = Core.bytesToBase64(oleBytes);
        olePart.appendChild(oleBin);

        const sid = `_x0000_i${30000 + (stamp % 10000) * 10 + idx}`;
        const objId = `_${1800000000 + stamp * 1000 + idx}`;
        const st = needShapetype ? Core.MT_SHAPETYPE : "";
        needShapetype = false;
        const altAttr = lx ? ` alt="${attrEsc(Core.LATEX_PREFIX + lx)}"` : "";
        const ns = `xmlns:w="${Core.NS_W}" xmlns:r="${Core.NS_R}" xmlns:v="${Core.NS_V}" xmlns:o="${Core.NS_O}"`;
        runXml =
          `<w:r ${ns}>${rPr}<w:object w:dxaOrig="${Math.round(pv.w * 20)}" w:dyaOrig="${Math.round(pv.h * 20)}">${st}` +
          `<v:shape id="${sid}" type="#_x0000_t75" style="width:${pv.w.toFixed(2)}pt;height:${pv.h.toFixed(2)}pt"${altAttr} o:ole="">` +
          `<v:imagedata r:id="${iRid}" o:title=""/></v:shape>` +
          `<o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="${sid}" DrawAspect="Content" ObjectID="${objId}" r:id="${oRid}"/>` +
          `</w:object></w:r>`;
      } else {
        const cx = Math.max(1, Math.round(pv.w * 12700));
        const cy = Math.max(1, Math.round(pv.h * 12700));
        const descr = attrEsc(lx ? Core.LATEX_PREFIX + lx : "MathDoc formula");
        const ns = `xmlns:w="${Core.NS_W}" xmlns:r="${Core.NS_R}" xmlns:wp="${Core.NS_WP}" xmlns:a="${Core.NS_A}" xmlns:pic="${Core.NS_PIC}"`;
        runXml =
          `<w:r ${ns}>${rPr}<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
          `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
          `<wp:docPr id="${1000 + idx}" name="MathDocEq${idx}" descr="${descr}"/>` +
          `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
          `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
          `<pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="eq${idx}.png" descr="${descr}"/><pic:cNvPicPr/></pic:nvPicPr>` +
          `<pic:blipFill><a:blip r:embed="${iRid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
          `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
          `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      }

      const runNode = pkgDoc.importNode(parser.parseFromString(runXml, "application/xml").documentElement, true);
      om.parentNode.replaceChild(runNode, om);
      count++;
    }

    const outXml = new SerCtor().serializeToString(pkgDoc);
    return { changed: count > 0, count, failed, ooxml: outXml };
  }

  return { convertFlatOpcEquations };
});
