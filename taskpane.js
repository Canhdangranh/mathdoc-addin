/* global Office, Word, MathfieldElement, mathVirtualKeyboard, MathDocCore, MathDocPreview, MathDocConvert */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // Tắt tải font/âm thanh ngoài mạng cho MathLive (font đã nhúng sẵn trong vendor/mathlive.css)
  if (typeof MathfieldElement !== "undefined") {
    MathfieldElement.fontsDirectory = null;
    MathfieldElement.soundsDirectory = null;
    MathfieldElement.keypressSound = null;
    MathfieldElement.plonkSound = null;
  }

  // Bảng ký hiệu mẫu từ MathDoc
  const PALETTE = [
    ["Mẫu", [
      ["\\frac{#@}{#?}", "Phân số"],
      ["\\sqrt{#@}", "Căn bậc hai"],
      ["\\sqrt[#?]{#@}", "Căn bậc n"],
      ["#@^{#?}", "Mũ"],
      ["#@_{#?}", "Chỉ số dưới"],
      ["#@_{#?}^{#?}", "Chỉ số trên dưới"],
      ["\\left(#@\\right)", "Ngoặc tròn"],
      ["\\left[#@\\right]", "Ngoặc vuông"],
      ["\\left\\{#@\\right\\}", "Ngoặc nhọn"],
      ["\\left|#@\\right|", "Giá trị tuyệt đối"],
      ["\\begin{cases}#@\\\\#?\\end{cases}", "Hệ phương trình", 1],
      ["\\left[\\begin{aligned}#@\\\\#?\\end{aligned}\\right.", "Hoặc (dấu [)", 1],
      ["\\overrightarrow{#@}", "Vectơ", 0, "\\overrightarrow{AB}"],
      ["\\widehat{#@}", "Góc", 0, "\\widehat{ABC}"],
      ["\\overline{#@}", "Gạch trên", 0, "\\overline{ab}"],
      ["\\lim_{#?\\to #?}", "Giới hạn", 1, "\\lim_{x\\to #?}"],
      ["\\int_{#?}^{#?}#@\\,\\mathrm{d}x", "Tích phân", 1, "\\int_{#?}^{#?}#@\\mathrm{d}x"],
      ["\\int #@\\,\\mathrm{d}x", "Nguyên hàm", 1, "\\int #@\\mathrm{d}x"],
      ["\\sum_{#?}^{#?}", "Tổng Σ"],
      ["\\log_{#?}#@", "Lôgarit cơ số a", 1],
      ["\\mathrm{C}_{#?}^{#?}", "Tổ hợp"],
      ["\\mathrm{A}_{#?}^{#?}", "Chỉnh hợp"],
    ]],
    ["Phép toán", [
      ["+", "Cộng"], ["-", "Trừ"], ["\\times", "Nhân"], ["\\cdot", "Nhân chấm"],
      [":", "Chia"], ["\\pm", "Cộng trừ"], ["\\mp", "Trừ cộng"], ["=", "Bằng"],
      ["\\ne", "Khác"], ["\\approx", "Xấp xỉ"], ["\\equiv", "Đồng nhất"], ["<", "Nhỏ hơn"],
      [">", "Lớn hơn"], ["\\le", "Nhỏ hơn hoặc bằng"], ["\\ge", "Lớn hơn hoặc bằng"],
      ["\\infty", "Vô cực"], ["+\\infty", "Dương vô cực"], ["-\\infty", "Âm vô cực"],
      ["^{\\circ}", "Độ", 0, "30^{\\circ}"], ["'", "Đạo hàm", 0, "f'"],
    ]],
    ["Tập hợp", [
      ["\\in", "Thuộc"], ["\\notin", "Không thuộc"], ["\\subset", "Tập con"], ["\\subseteq", "Tập con hoặc bằng"],
      ["\\cup", "Hợp"], ["\\cap", "Giao"], ["\\setminus", "Hiệu"], ["\\varnothing", "Tập rỗng"],
      ["\\mathbb{N}", "Số tự nhiên"], ["\\mathbb{N}^*", "Tự nhiên khác 0"], ["\\mathbb{Z}", "Số nguyên"],
      ["\\mathbb{Q}", "Số hữu tỉ"], ["\\mathbb{R}", "Số thực"],
      ["\\forall", "Với mọi"], ["\\exists", "Tồn tại"], ["\\Rightarrow", "Suy ra"],
      ["\\Leftrightarrow", "Tương đương"], ["\\to", "Tiến tới"],
      ["\\left[#@;#?\\right]", "Đoạn", 1], ["\\left(#@;#?\\right)", "Khoảng", 1],
    ]],
    ["Hình học", [
      ["\\perp", "Vuông góc"], ["\\parallel", "Song song"], ["\\angle", "Góc"], ["\\triangle", "Tam giác"],
      ["\\backsim", "Đồng dạng"], ["\\cong", "Bằng nhau"],
      ["\\widehat{#@}", "Góc có mũ", 0, "\\widehat{ABC}"],
      ["\\overrightarrow{#@}", "Vectơ AB", 0, "\\overrightarrow{AB}"],
      ["\\vec{#@}", "Vectơ ngắn", 0, "\\vec{u}"],
      ["\\pi", "Pi"], ["\\left(O;R\\right)", "Đường tròn", 1],
      ["\\left|\\overrightarrow{#@}\\right|", "Độ dài vectơ", 1, "\\left|\\overrightarrow{AB}\\right|"],
    ]],
    ["Hy Lạp", "alpha beta gamma delta varepsilon theta lambda mu pi rho sigma tau varphi omega Delta Sigma Phi Omega"
      .split(" ").map((g) => ["\\" + g, g])],
    ["Hàm số", [
      ["\\sin", "sin"], ["\\cos", "cos"], ["\\tan", "tan"], ["\\cot", "cot"],
      ["\\log", "log"], ["\\ln", "ln"], ["\\mathrm{e}^{#?}", "e mũ"], ["\\mathrm{d}x", "dx"],
      ["f\\left(x\\right)", "f(x)", 1], ["f'\\left(x\\right)", "f'(x)", 1],
    ]],
  ];

  const mf = $("mf");
  const ta = $("latex");
  const previewBox = $("previewBox");
  const previewMeta = $("previewMeta");
  const statusEl = $("status");
  const sizeSel = $("eqSize");
  const modeSel = $("insertMode");
  const fallbackHint = $("fallbackHint");
  const editBanner = $("editBanner");
  const editBannerText = $("editBannerText");
  const btnInsert = $("btnInsert");
  const btnEdit = $("btnEdit");
  const btnConvertEq = $("btnConvertEq");

  let inWord = false;
  let isEditing = false;
  let palTab = 0;
  let syncing = false;
  let busy = false;

  // Nhúng CSS xem trước MathML kiểu Times New Roman
  const pvStyleEl = document.createElement("style");
  // cùng kiểu chữ với ảnh công thức (phông LaTeX "MD LM Math" của MathDoc)
  function applyPreviewCss() {
    const PSx = MathDocPreview.style();
    pvStyleEl.textContent = PSx.face + PSx.css;
  }
  applyPreviewCss();
  document.head.appendChild(pvStyleEl);

  function setStatus(msg, kind) {
    statusEl.textContent = msg;
    statusEl.className = "status" + (kind ? " " + kind : "");
  }

  function setBusy(on, msg) {
    busy = on;
    btnInsert.disabled = on;
    btnEdit.disabled = on;
    btnConvertEq.disabled = on;
    const rf = document.getElementById("btnReformat"); if (rf) rf.disabled = on;
    if (msg) setStatus(msg);
  }

  function getPlacement() {
    const r = document.querySelector('input[name="placement"]:checked');
    return r ? r.value : "inline";
  }

  function setPlacement(val) {
    const r = document.querySelector(`input[name="placement"][value="${val === "display" ? "display" : "inline"}"]`);
    if (r) r.checked = true;
  }

  function setEditMode(on, label) {
    isEditing = on;
    editBanner.hidden = !on;
    if (label) editBannerText.textContent = label;
    btnInsert.textContent = on ? "Cập nhật công thức" : "Chèn vào Word";
  }

  function getMfLatex() {
    try {
      return mf.getValue("latex-expanded");
    } catch (_) {
      return mf.value || "";
    }
  }

  function escHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function palMml(latex) {
    const src = latex.replace(/#[@?]/g, "□");
    try {
      const om = MathDocCore.parseOmmlXml(MathDocCore.latexToOmml(src));
      let mml = MathDocCore.tightenMml(MathDocCore.ommlToMathml(om));
      mml = mml.replace(/<(mi|mo|mtext)([^>]*)>□<\/\1>/g, '<mi class="ph" mathvariant="normal">□</mi>');
      return `<math displaystyle="false">${mml}</math>`;
    } catch (_) {
      return `<span>${escHtml(latex)}</span>`;
    }
  }

  function renderPalette() {
    const tabsEl = $("palTabs");
    const boxEl = $("palette");
    palTab = Math.max(0, Math.min(palTab, PALETTE.length - 1));
    tabsEl.innerHTML = PALETTE.map(
      ([name], i) => `<button type="button" role="tab" data-pt="${i}" class="${i === palTab ? "on" : ""}">${escHtml(name)}</button>`
    ).join("");
    const [, items] = PALETTE[palTab];
    boxEl.innerHTML = items
      .map(
        ([ins, title, wide, view]) =>
          `<button type="button" class="${wide ? "wide" : ""}" data-ins="${escHtml(ins)}" title="${escHtml(title)}">${palMml(view || ins)}</button>`
      )
      .join("");
  }

  function updatePreview() {
    const lx = (ta.value || "").trim();
    if (!lx) {
      previewBox.innerHTML = '<span class="preview-empty">Nhập công thức ở trên để xem trước</span>';
      previewMeta.textContent = "";
      return;
    }
    const pt = chosenPt() || autoPt;
    try {
      const om = MathDocCore.latexToStyledOmml(lx, { font: "Times New Roman", pt });
      const mml = MathDocPreview.adjustMml(MathDocCore.tightenMml(MathDocCore.ommlToMathml(om)));
      previewBox.style.fontSize = pt + "pt";
      previewBox.innerHTML = `<math displaystyle="true">${mml}</math>`;
      previewMeta.textContent = chosenPt() ? `${pt}pt` : `tự động · ${pt}pt`;
    } catch (e) {
      previewBox.innerHTML = `<span class="preview-empty" style="color:#cf222e">Lỗi cú pháp: ${escHtml(e.message)}</span>`;
      previewMeta.textContent = "";
    }
  }

  // Cỡ đã chọn (số) hoặc null nếu "Tự động (theo chữ)"
  function chosenPt() { const v = Number(sizeSel.value); return isFinite(v) && v > 0 ? v : null; }
  let autoPt = 13;      // cỡ tự động gần nhất (cho khung xem trước)
  let editTextPt = null; // cỡ chữ quanh công thức đang sửa
  let loadedLatex = "";  // LaTeX vừa nạp từ Word (để biết người dùng đã sửa dở chưa)

  function setFormulaText(lx) {
    syncing = true;
    try {
      ta.value = lx;
      mf.value = lx;
    } finally {
      syncing = false;
    }
    updatePreview();
  }

  // ------------------------------------------------ Chèn / Cập nhật công thức
  async function insertOrUpdate() {
    if (busy) return;
    const latex = (ta.value || "").trim();
    if (!latex) {
      setStatus("Hãy nhập công thức trước khi chèn.", "warn");
      mf.focus();
      return;
    }
    let pt = chosenPt();
    if (!pt) {
      if (isEditing && editTextPt) pt = editTextPt;
      else if (inWord) { try { pt = await MathDocWord.cursorTextSize(); } catch (_) { pt = null; } }
      pt = pt || 13;
      autoPt = pt;
    }
    // khi sửa: thay đúng chỗ, giữ nguyên đoạn văn (không tạo đoạn riêng)
    const display = !isEditing && getPlacement() === "display";
    const mode = modeSel.value;

    setBusy(true, "Đang tạo đối tượng công thức…");
    try {
      const data = MathDocCore.latexToMathTypeData(latex, { font: "Times New Roman", pt });
      const pv = await MathDocPreview.renderMathmlToPng(data.mml, pt);
      const ooxml =
        mode === "ole"
          ? MathDocCore.buildMathTypeFlatOpc({
              oleBytes: data.ole,
              pngBytes: pv.png,
              widthPt: pv.w,
              heightPt: pv.h,
              descentPt: pv.descent,
              latex,
              display,
            })
          : MathDocCore.buildImageFlatOpc({
              pngBytes: pv.png,
              widthPt: pv.w,
              heightPt: pv.h,
              descentPt: pv.descent,
              latex,
              display,
            });

      if (!inWord) {
        const check =
          mode === "ole"
            ? MathDocCore.inspectOoxmlForOle(ooxml)
            : { ok: !!MathDocCore.extractFormulaFromFlatOpc(ooxml) };
        setStatus(
          `[Chế độ xem thử ngoài Word] Tạo ${mode === "ole" ? "OLE MathType" : "Ảnh PNG"} thành công ` +
          `(${pv.w.toFixed(1)}×${pv.h.toFixed(1)}pt, descent=${pv.descent.toFixed(1)}pt, OLE=${data.ole.length}B, PNG=${pv.png.length}B). ` +
          `Đọc ngược: ${check.ok ? "OK" : "kiểm tra lại"}.`,
          "ok"
        );
        return;
      }

      if (isEditing && !(await MathDocWord.selectionIsFormula())) {
        setStatus("Công thức cần thay không còn được chọn. Hãy bấm lại vào công thức đó trong Word rồi bấm Cập nhật.", "warn");
        return;
      }
      await Word.run(async (context) => {
        context.document.getSelection().insertOoxml(ooxml, Word.InsertLocation.replace);
        await context.sync();
      });

      const wasEdit = isEditing;
      loadedLatex = latex; // đã đưa vào Word: không còn là "sửa dở"
      if (isEditing) setEditMode(false);
      setStatus(
        (wasEdit ? "Đã cập nhật" : "Đã chèn") +
          (mode === "ole" ? " đối tượng MathType" : " ảnh công thức (dự phòng)") +
          (display ? " (riêng dòng)." : " (cùng dòng)."),
        "ok"
      );
    } catch (err) {
      if (mode === "ole") {
        setStatus(
          `Word báo lỗi khi chèn OLE (${err.code || err.message || err}). ` +
          `Hãy chuyển mục "Kiểu chèn" sang "Ảnh công thức (dự phòng)" hoặc chạy Trang kiểm chứng OLE để xem chi tiết.`,
          "err"
        );
      } else {
        setStatus("Không chèn được công thức: " + (err.message || err), "err");
      }
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------ Sửa công thức đang chọn
  async function editSelected() {
    if (busy) return;
    if (!inWord) {
      setStatus("Cần mở add-in trong Word để đọc công thức đang chọn.", "warn");
      return;
    }
    setBusy(true, "Đang đọc công thức đang chọn…");
    try {
      const found = await MathDocWord.readSelected();
      if (found.error) { setStatus(found.error, "warn"); return; }
      setFormulaText(found.latex);
      // cỡ tự động: theo chữ quanh công thức; không xác định được thì giữ cỡ gốc của công thức MathType
      editTextPt = found.textPt || found.sizePt || null;
      if (editTextPt) autoPt = editTextPt;
      loadedLatex = (found.latex || "").trim();
      updatePreview();
      const srcName = { ole: "đối tượng MathType", alt: "đối tượng MathType (mã LaTeX đã lưu)", omml: "Word Equation", "alt-drawing": "ảnh công thức MathDoc", "alt-vml": "đối tượng MathType (mã LaTeX đã lưu)" }[found.source] || found.source;
      setEditMode(true, `Đang sửa ${srcName}`);
      setStatus(`Đã nạp ${srcName}. Sửa xong bấm "Cập nhật công thức" (công thức trong Word vẫn phải đang được chọn).`, "ok");
      mf.focus();
    } catch (err) {
      setStatus("Lỗi đọc công thức: " + (err.message || err), "err");
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------ Đổi Equation -> MathType
  async function convertEquations() {
    if (busy) return;
    if (!inWord) {
      setStatus("Cần mở add-in trong Word để đổi Equation sang MathType.", "warn");
      return;
    }
    const mode = modeSel.value;
    const pt = chosenPt() || 13;
    const modeLabel = mode === "ole" ? "đối tượng MathType" : "ảnh công thức (dự phòng)";

    setBusy(true, "Đang quét công thức Word Equation…");
    try {
      let converted = 0;
      let failed = 0;

      // 1. Thử vùng chọn trước: nếu vùng chọn có m:oMath thì chỉ đổi trong vùng chọn
      let selOoxml = "";
      await Word.run(async (context) => {
        const res = context.document.getSelection().getOoxml();
        await context.sync();
        selOoxml = res.value;
      });

      if (selOoxml.includes(":oMath")) {
        const r = await MathDocConvert.convertFlatOpcEquations(selOoxml, {
          mode,
          pt,
          renderBatch: (list, p) => MathDocPreview.renderOmmlBatch(list, p),
        });
        if (r.changed) {
          await Word.run(async (context) => {
            context.document.getSelection().insertOoxml(r.ooxml, Word.InsertLocation.replace);
            await context.sync();
          });
          setStatus(
            `Đã đổi ${r.count} công thức Equation trong vùng chọn sang ${modeLabel}` +
            (r.failed ? ` (${r.failed} lỗi).` : "."),
            "ok"
          );
          return;
        }
      }

      // 2. Không có Equation trong vùng chọn -> duyệt từng đoạn trong cả văn bản
      await Word.run(async (context) => {
        const paras = context.document.body.paragraphs;
        paras.load("items");
        await context.sync();

        const total = paras.items.length;
        const BATCH = 20;
        for (let start = 0; start < total; start += BATCH) {
          const slice = paras.items.slice(start, start + BATCH);
          const ooxmls = slice.map((p) => p.getOoxml());
          await context.sync();

          let dirtyInBatch = false;
          for (let j = 0; j < slice.length; j++) {
            const raw = ooxmls[j].value;
            if (!raw || !raw.includes(":oMath")) continue;
            setStatus(`Đang đổi đoạn ${start + j + 1}/${total}…`);
            const res = await MathDocConvert.convertFlatOpcEquations(raw, {
              mode,
              pt,
              renderBatch: (list, p) => MathDocPreview.renderOmmlBatch(list, p),
            });
            if (res.changed) {
              slice[j].insertOoxml(res.ooxml, Word.InsertLocation.replace);
              converted += res.count;
              failed += res.failed;
              dirtyInBatch = true;
            }
          }
          if (dirtyInBatch) await context.sync();
        }
      });

      if (converted === 0) {
        setStatus("Không tìm thấy công thức Word Equation nào trong tài liệu.", "warn");
      } else {
        setStatus(
          `Đã đổi ${converted} công thức Equation sang ${modeLabel}` +
          (failed ? ` (${failed} công thức giữ nguyên do lỗi).` : "."),
          "ok"
        );
      }
    } catch (err) {
      setStatus("Lỗi khi đổi Equation: " + (err.message || err), "err");
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------ Định dạng lại công thức MathType
  // Làm từng phần nhỏ: mỗi lần đọc ~25 đoạn (một lần gọi Word), chỉ thay những đoạn có công thức MathType.
  // KHÔNG đọc cả văn bản một lần: văn bản dài, nhiều công thức sẽ ra hàng chục MB và làm Word treo.
  let reformatArmed = 0, reformatRunning = false, reformatStop = false;
  const CHUNK = 25;
  const pause = () => new Promise((r) => setTimeout(r, 30)); // nhường Word một nhịp giữa các phần

  async function reformatMathType() {
    const btn = $("btnReformat");
    if (reformatRunning) { reformatStop = true; btn.textContent = "Đang dừng…"; return; }
    if (busy) return;
    if (!inWord) { setStatus("Cần mở add-in trong Word để định dạng lại công thức.", "warn"); return; }
    const fixedPt = chosenPt(); // null = tự động theo chữ của từng đoạn
    const styleName = MathDocPreview.getMode() === "latex" ? "kiểu LaTeX" : "giống MathType (Times New Roman)";
    const sizeName = fixedPt ? `cỡ ${fixedPt} pt` : "cỡ theo chữ của từng đoạn";

    // bấm lần đầu: chỉ hỏi lại (không quét trước — quét cả văn bản dài rất chậm)
    if (Date.now() - reformatArmed > 10000) {
      reformatArmed = Date.now();
      let scopeSel = false;
      try {
        await Word.run(async (context) => { const sel = context.document.getSelection(); sel.load("isEmpty"); await context.sync(); scopeSel = !sel.isEmpty; });
      } catch (_) {}
      setStatus(`Sẽ vẽ lại mọi công thức MathType trong ${scopeSel ? "vùng chọn" : "cả văn bản"} (${sizeName}, ${styleName}). Bấm nút lần nữa trong 10 giây để bắt đầu; trong lúc chạy bấm nút để dừng. Văn bản dài nên chọn từng phần (vài trang) để làm, và lưu một bản sao trước.`, "warn");
      return;
    }
    reformatArmed = 0;
    reformatRunning = true; reformatStop = false;
    setBusy(true);
    btn.disabled = false; btn.textContent = "Dừng định dạng lại";
    let done = 0, failed = 0, nParas = 0, scanned = 0;
    try {
      await Word.run(async (context) => {
        const sel = context.document.getSelection();
        sel.load("isEmpty");
        await context.sync();
        const paras = sel.isEmpty ? context.document.body.paragraphs : sel.paragraphs;
        paras.load("items");
        await context.sync();
        const items = paras.items;
        nParas = items.length;

        // xử lí một đoạn có công thức: đọc riêng đoạn đó, đổi, thay lại
        const fixPara = async (p) => {
          const x = p.getOoxml();
          await context.sync();
          const raw = x.value;
          if (!/ProgID="Equation\.(DSMT|3)/.test(raw)) return;
          const t = MathDocWord.mathTypeToOmml(raw);
          failed += t.failed;
          if (!t.count) return;
          const ppt = fixedPt || MathDocWord.textSizeFromOoxml(raw) || 13;
          const r = await MathDocConvert.convertFlatOpcEquations(t.xml, {
            mode: "ole", pt: ppt, renderBatch: (lst, q) => MathDocPreview.renderOmmlBatch(lst, q),
          });
          if (r.changed) {
            p.insertOoxml(r.ooxml, Word.InsertLocation.replace);
            await context.sync();
            done += r.count; failed += r.failed;
          }
        };

        for (let i = 0; i < items.length && !reformatStop; i += CHUNK) {
          const j = Math.min(i + CHUNK, items.length) - 1;
          // đọc một phần (nhiều đoạn) một lần để biết đoạn nào có công thức
          let idx = null;
          try {
            const ox = items[i].getRange("Start").expandTo(items[j].getRange("End")).getOoxml();
            await context.sync();
            if (/ProgID="Equation\.(DSMT|3)/.test(ox.value)) {
              const loc = MathDocWord.mathTypeParagraphIndexes(ox.value);
              const n = j - i + 1;
              if (loc.count === n || loc.count === n + 1) idx = loc.idx.filter((k) => k < n);
            } else idx = [];
          } catch (_) { idx = null; }
          const targets = idx ? idx.map((k) => items[i + k]) : items.slice(i, j + 1); // không xác định được: xét từng đoạn
          for (const p of targets) {
            if (reformatStop) break;
            await fixPara(p);
          }
          scanned = j + 1;
          setStatus(`Đang định dạng lại… đoạn ${scanned}/${nParas} · đã vẽ lại ${done} công thức`);
          await pause();
        }
      });
      const head = reformatStop ? `Đã dừng ở đoạn ${scanned}/${nParas}. ` : "";
      setStatus(`${head}Đã định dạng lại ${done} công thức MathType (${sizeName}, ${styleName})` + (failed ? `; ${failed} công thức không đọc được, giữ nguyên.` : "."), done || !failed ? "ok" : "warn");
    } catch (err) {
      setStatus(`Lỗi khi định dạng lại (đã xong ${done} công thức): ` + (err.message || err), "err");
    } finally {
      reformatRunning = false; reformatStop = false;
      btn.textContent = "Định dạng lại công thức MathType";
      setBusy(false);
    }
  }

  // ------------------------------------------------ Sự kiện giao diện
  function bindEvents() {
    renderPalette();

    $("palTabs").addEventListener("mousedown", (e) => {
      const b = e.target.closest("[data-pt]");
      if (!b) return;
      e.preventDefault();
      palTab = Number(b.dataset.pt) || 0;
      renderPalette();
    });

    $("palette").addEventListener("mousedown", (e) => {
      const b = e.target.closest("[data-ins]");
      if (!b) return;
      e.preventDefault();
      mf.focus();
      mf.executeCommand([
        "insert",
        b.dataset.ins,
        { insertionMode: "replaceSelection", selectionMode: "placeholder", format: "latex" },
      ]);
      syncing = true;
      ta.value = getMfLatex();
      syncing = false;
      updatePreview();
    });

    mf.addEventListener("input", () => {
      if (syncing) return;
      syncing = true;
      ta.value = getMfLatex();
      syncing = false;
      updatePreview();
    });

    mf.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          insertOrUpdate();
        }
      },
      true
    );

    ta.addEventListener("input", () => {
      if (syncing) return;
      syncing = true;
      mf.value = ta.value;
      syncing = false;
      updatePreview();
    });

    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        insertOrUpdate();
      }
    });

    sizeSel.addEventListener("change", () => {
      try { localStorage.setItem("mathdoc.addin.size2", sizeSel.value); } catch (_) {}
      updatePreview();
    });

    modeSel.addEventListener("change", () => {
      try { localStorage.setItem("mathdoc.addin.mode", modeSel.value); } catch (_) {}
      fallbackHint.hidden = modeSel.value !== "image";
    });

    // Khôi phục tuỳ chọn đã lưu
    try {
      const s = localStorage.getItem("mathdoc.addin.size2");
      if (s) sizeSel.value = s;
      const m = localStorage.getItem("mathdoc.addin.mode");
      if (m) modeSel.value = m;
    } catch (_) {}
    fallbackHint.hidden = modeSel.value !== "image";

    $("btnKbd").onclick = () => {
      mf.focus();
      if (typeof mathVirtualKeyboard !== "undefined") {
        if (mathVirtualKeyboard.visible) mathVirtualKeyboard.hide();
        else mathVirtualKeyboard.show();
      }
    };

    $("btnClear").onclick = () => {
      loadedLatex = "";
      setFormulaText("");
      mf.focus();
    };

    $("btnCancelEdit").onclick = () => {
      setEditMode(false);
      setStatus("Đã huỷ chế độ sửa. Bấm Chèn để chèn công thức mới.");
    };

    btnInsert.onclick = insertOrUpdate;
    btnEdit.onclick = editSelected;
    btnConvertEq.onclick = convertEquations;
    $("btnReformat").onclick = reformatMathType;
    const imgSel = $("imgStyle");
    imgSel.value = MathDocPreview.getMode();
    imgSel.addEventListener("change", () => { MathDocPreview.setMode(imgSel.value); applyPreviewCss(); updatePreview(); });
  }

  // ------------------------------------------------ Bấm vào công thức trong Word: tự nạp để sửa
  let selTimer = null;
  function onSelectionChanged() {
    clearTimeout(selTimer);
    selTimer = setTimeout(autoOpenSelected, 350);
  }
  async function autoOpenSelected() {
    const cb = $("autoOpen");
    if (!cb || !cb.checked || busy) return;
    // đang gõ dở công thức chưa chèn/cập nhật: không ghi đè
    const cur = (ta.value || "").trim();
    if (cur && cur !== loadedLatex) return;
    try {
      if (!(await MathDocWord.selectionIsFormula())) return;
      const found = await MathDocWord.readSelected();
      if (!found || found.error || (found.latex || "").trim() === loadedLatex && isEditing) return;
      setFormulaText(found.latex);
      editTextPt = found.textPt || found.sizePt || null;
      if (editTextPt) autoPt = editTextPt;
      loadedLatex = (found.latex || "").trim();
      updatePreview();
      setEditMode(true, "Đang sửa công thức đã chọn");
      setStatus('Đã mở công thức vừa bấm. Sửa xong bấm "Cập nhật công thức".', "ok");
    } catch (_) { /* bỏ qua: không phải công thức */ }
  }

  function boot(isWordHost, platform) {
    inWord = !!isWordHost;
    const pill = $("envPill");
    if (inWord) {
      pill.textContent = "Word" + (platform ? " · " + platform : "");
      pill.classList.add("word");
    } else {
      pill.textContent = "Xem thử ngoài Word";
    }
    bindEvents();
    const cb = $("autoOpen");
    try { const v = localStorage.getItem("mathdoc.autoOpen"); if (v) cb.checked = v === "1"; } catch (_) {}
    cb.addEventListener("change", () => { try { localStorage.setItem("mathdoc.autoOpen", cb.checked ? "1" : "0"); } catch (_) {} });
    if (inWord && Office.context && Office.context.document && Office.context.document.addHandlerAsync) {
      Office.context.document.addHandlerAsync(Office.EventType.DocumentSelectionChanged, onSelectionChanged);
    }
  }

  if (typeof Office !== "undefined" && Office.onReady) {
    Office.onReady((info) => {
      boot(info && info.host === Office.HostType.Word, info && info.platform);
    });
  } else {
    boot(false, "");
  }
})();
