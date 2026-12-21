/* global MathDocCore, MathDocPreviewStyle */
// Dựng ảnh hiển thị (PNG ~290 dpi) cho đối tượng MathType — chép đúng cách hàm eqPreviews của MathDoc:
//  • kiểu chữ LaTeX (phông "MD LM Math" nhúng sẵn, chữ trong \text dùng Times New Roman), kiểu riêng dòng (displaystyle);
//  • đo trong shadow DOM với đúng CSS của ảnh, hộp ảnh ít nhất cao bằng một dòng chữ Times;
//  • vẽ qua SVG foreignObject lên canvas gấp 3 lần.
// Kiểu CSS + phông lấy từ lib/preview-style.js (scripts/cap_nhat_core trích từ MathDoc.html).

(function (root) {
  "use strict";

  const S = 3; // độ phân giải gấp 3 (khoảng 290 dpi)

  // Kiểu chữ của ảnh: "times" = giống MathType (Times New Roman, kí hiệu STIX) — mặc định;
  // "latex" = kiểu LaTeX (phông Latin Modern như MathDoc)
  let mode = "times";
  try { mode = localStorage.getItem("mathdoc.imgStyle") || "times"; } catch (_) {}
  function setMode(m) { mode = m === "latex" ? "latex" : "times"; try { localStorage.setItem("mathdoc.imgStyle", mode); } catch (_) {} }
  function getMode() { return mode; }
  function style() {
    const st = root.MathDocPreviewStyle || {};
    if (mode === "latex" && st.cssLm && st.face) return { css: st.cssLm, face: st.face };
    // chữ nghiêng Times đè lên dấu ngoặc đứng sau (WebKit không có "italic correction" như MathType): chừa một khoảng nhỏ
    return { css: st.css || (MathDocCore && MathDocCore.PREVIEW_CSS) || "", face: "" };
  }

  // Kiểu Times: chữ nghiêng (một chữ cái) đè lên dấu ngoặc / dấu | đứng sát sau nó (WebKit không có "italic
  // correction" như MathType; CSS padding trên <mi> bị bỏ qua) -> chèn một khoảng trắng nhỏ vào MathML.
  function adjustMml(mml) {
    if (mode === "latex" || !mml) return mml;
    return mml.replace(/(<mi>[A-Za-z\u0391-\u03c9]<\/mi>)(?=(?:<\/?mrow[^>]*>)*<mo[^>]*>[)\]|}])/g, '$1<mspace width="0.13em"/>')
      .replace(/(<mi>[A-Za-z]<\/mi>)(?=(?:<\/?mrow[^>]*>)*<mo[^>]*>[(\[])/g, '$1<mspace width="0.1em"/>');
  }

  let fontReady = null;
  function ensureFont(PS) {
    if (!PS.face || !document.fonts) return Promise.resolve();
    if (!fontReady) {
      // nạp phông vào trang một lần để đo đúng kích thước
      const el = document.createElement("style");
      el.textContent = PS.face;
      document.head.appendChild(el);
      fontReady = document.fonts.load('16px "MD LM Math"').catch(() => {});
    }
    return fontReady;
  }

  async function render(items, onProgress) {
    const PS = style();
    for (const it of items) it.mml = adjustMml(it.mml);
    await ensureFont(PS);
    // đo trong một vùng riêng (shadow DOM) với đúng kiểu chữ của ảnh
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:-99999px;top:0;visibility:hidden";
    document.body.appendChild(host);
    const sh = host.attachShadow({ mode: "open" });
    sh.innerHTML = `<style>${PS.css}</style><div style="font-family:'Times New Roman',Times,serif">` +
      items.map((it) => `<div style="font-size:${it.sz}pt;line-height:normal;white-space:nowrap;display:inline-block;padding:2px"><span style="display:inline-block;width:0;height:0"></span><math displaystyle="true">${it.mml}</math></div>`).join("<br>") +
      "</div>";
    const box = sh.lastElementChild;
    Array.from(box.querySelectorAll(":scope > div")).forEach((d, i) => {
      const m = d.querySelector("math").getBoundingClientRect(), mk = d.querySelector("span").getBoundingClientRect(), dr = d.getBoundingClientRect();
      const it = items[i];
      // hộp ảnh ít nhất cao bằng một dòng chữ Times (như MathType): lên 0,86 em, xuống 0,16 em quanh đường chân chữ
      const em = it.sz * 96 / 72;
      const base = mk.bottom - dr.top;
      const top = Math.min(m.top - dr.top - 1, base - 0.86 * em);
      const bottom = Math.max(m.bottom - dr.top + 1, base + 0.16 * em);
      // lề ngang: chữ nghiêng (nhất là Times) nhô ra ngoài hộp đo, không chừa thì bị cắt đuôi
      const padX = Math.ceil(0.12 * em);
      it.w = Math.ceil(m.width) + 2 * padX;
      it.h = Math.ceil(bottom - top);
      // phần làm tròn chiều cao dồn lên phía trên ảnh; phần dưới đường chân chữ giữ đúng (để hạ công thức đúng bằng nó)
      it.ox = m.left - dr.left - padX; it.oy = bottom - it.h;
      it.desc = bottom - base;
    });
    host.remove();

    const out = new Array(items.length);
    let done = 0;
    const one = async (i) => {
      const it = items[i];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${it.w}" height="${it.h}"><foreignObject x="0" y="0" width="${it.w}" height="${it.h}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:absolute;left:${-it.ox}px;top:${-it.oy}px;font-family:'Times New Roman',Times,serif;font-size:${it.sz}pt;line-height:normal;white-space:nowrap;display:inline-block;padding:2px;color:#000"><style>${PS.face}${PS.css}</style><span style="display:inline-block;width:0;height:0"></span><math xmlns="http://www.w3.org/1998/Math/MathML" displaystyle="true">${it.mml}</math></div></foreignObject></svg>`;
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await img.decode();
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(it.w * S)); c.height = Math.max(1, Math.round(it.h * S));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Không tạo được ảnh công thức"))), "image/png"));
      out[i] = { png: new Uint8Array(await blob.arrayBuffer()), w: it.w * 0.75, h: it.h * 0.75, descent: Math.max(0, it.desc * 0.75) };
      done++;
      if (onProgress) onProgress(done, items.length);
    };
    for (let i = 0; i < items.length; i += 8) await Promise.all(items.slice(i, i + 8).map((_, k) => one(i + k)));
    return out;
  }

  // Một công thức MathML (đã qua tightenMml) -> { png, w, h, descent } (đơn vị pt)
  async function renderMathmlToPng(mml, pt) {
    return (await render([{ sz: pt || 13, mml }]))[0];
  }

  // Danh sách DOM m:oMath -> mảng { png, w, h, descent }
  async function renderOmmlBatch(omList, ptDefault, onProgress) {
    const items = omList.map((om) => {
      const szEl = MathDocCore.mathBaseSzEl(om);
      const sz = szEl ? +szEl.getAttributeNS(MathDocCore.NS_W, "val") / 2 || ptDefault || 13 : ptDefault || 13;
      return { sz, mml: MathDocCore.tightenMml(MathDocCore.ommlToMathml(om)) };
    });
    return render(items, onProgress);
  }

  root.MathDocPreview = { renderMathmlToPng, renderOmmlBatch, style, setMode, getMode, adjustMml };
})(typeof globalThis !== "undefined" ? globalThis : this);
