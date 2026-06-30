import "./styles.css";
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/500.css";
import "@fontsource/vazirmatn/700.css";
import "@fontsource/lalezar/400.css";
import "@fontsource/noto-naskh-arabic/400.css";
import "@fontsource/noto-naskh-arabic/700.css";
import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import {
  Archive,
  Bold,
  Check,
  Download,
  FileText,
  Trash2,
  Type,
  Upload,
  X,
  createIcons,
} from "lucide";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const DISPLAY_SCALE = window.devicePixelRatio > 1 ? 1.35 : 1.55;
const EXPORT_SCALE = 2.4;
const AUTO_FONT = { label: "Auto", family: null, auto: true };
const FONT_OPTIONS = [
  AUTO_FONT,
  { label: "Vazirmatn", family: "Vazirmatn" },
  { label: "IRANSans", family: "IRANSans, IranSans" },
  { label: "IRANYekan", family: "IRANYekan, IranYekan, 'IRANYekanX'" },
  { label: "Yekan Bakh", family: "'Yekan Bakh', YekanBakh" },
  { label: "Dana", family: "Dana" },
  { label: "Peyda", family: "Peyda" },
  { label: "Estedad", family: "Estedad" },
  { label: "Kalameh", family: "Kalameh" },
  { label: "Morabba", family: "Morabba" },
  { label: "Anjoman", family: "Anjoman" },
  { label: "B Yekan", family: "'B Yekan', BYekan" },
  { label: "Shabnam", family: "Shabnam" },
  { label: "Sahel", family: "Sahel" },
  { label: "Samim", family: "Samim" },
  { label: "Vazir", family: "Vazir" },
  { label: "Tanha", family: "Tanha" },
  { label: "Parastoo", family: "Parastoo" },
  { label: "Gandom", family: "Gandom" },
  { label: "Lalezar", family: "Lalezar" },
  { label: "Nahid", family: "Nahid" },
  { label: "IranNastaliq", family: "IranNastaliq" },
  { label: "B Nazanin", family: "'B Nazanin', BNazanin" },
  { label: "B Mitra", family: "'B Mitra', BMitra" },
  { label: "B Zar", family: "'B Zar', BZar" },
  { label: "B Titr", family: "'B Titr', BTitr" },
  { label: "B Lotus", family: "'B Lotus', BLotus" },
  { label: "Noto Naskh", family: "'Noto Naskh Arabic'" },
  { label: "Tahoma", family: "Tahoma" },
];

const els = {
  fileInput: document.querySelector("#fileInput"),
  fileList: document.querySelector("#fileList"),
  pages: document.querySelector("#pages"),
  emptyState: document.querySelector("#emptyState"),
  activeName: document.querySelector("#activeName"),
  dropZone: document.querySelector("#dropZone"),
  addTextButton: document.querySelector("#addTextButton"),
  fontSelect: document.querySelector("#fontSelect"),
  downloadButton: document.querySelector("#downloadButton"),
  downloadAllButton: document.querySelector("#downloadAllButton"),
  clearButton: document.querySelector("#clearButton"),
};

const state = {
  docs: [],
  activeId: null,
  addText: false,
  selectedFont: AUTO_FONT,
  fallbackFont: FONT_OPTIONS[1],
  editor: null,
  selection: null,
  dragEdit: null,
  statusTimer: 0,
};

createIcons({
  icons: { Archive, Bold, Check, Download, FileText, Trash2, Type, Upload, X },
});

initFontMenu();

els.fileInput.addEventListener("change", async (event) => {
  await addFiles([...event.target.files]);
  event.target.value = "";
});

els.addTextButton.addEventListener("click", () => {
  state.addText = !state.addText;
  els.addTextButton.classList.toggle("active", state.addText);
  els.addTextButton.setAttribute("aria-pressed", String(state.addText));
});

els.fontSelect.addEventListener("change", () => {
  state.selectedFont = FONT_OPTIONS[Number(els.fontSelect.value)] ?? AUTO_FONT;
  if (!state.selectedFont.auto) state.fallbackFont = state.selectedFont;
  document.documentElement.style.setProperty("--editor-font", fontStack(resolveFont(state.selectedFont).family));
});

els.downloadButton.addEventListener("click", async () => {
  const doc = activeDoc();
  if (!doc) return;
  await downloadDoc(doc);
});

els.downloadAllButton.addEventListener("click", async () => {
  if (!state.docs.length) return;
  setBusy(true);
  try {
    const zip = new JSZip();
    for (const doc of state.docs) {
      const blob = await exportDoc(doc);
      zip.file(outputName(doc.name), blob);
    }
    const bundle = await zip.generateAsync({ type: "blob" });
    saveBlob(bundle, "pdf-edited.zip");
    toast("آماده شد");
  } finally {
    setBusy(false);
  }
});

els.clearButton.addEventListener("click", () => {
  state.docs = [];
  state.activeId = null;
  state.addText = false;
  els.addTextButton.classList.remove("active");
  renderFileList();
  renderEmpty();
});

for (const eventName of ["dragenter", "dragover"]) {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.add("dragging");
  });
}

for (const eventName of ["dragleave", "drop"]) {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.remove("dragging");
  });
}

els.dropZone.addEventListener("drop", async (event) => {
  const files = [...event.dataTransfer.files].filter((file) => file.type === "application/pdf" || file.name.endsWith(".pdf"));
  await addFiles(files);
});

async function addFiles(files) {
  const pdfs = files.filter((file) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
  if (!pdfs.length) return;
  setBusy(true);
  try {
    for (const file of pdfs) {
      const buffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: buffer.slice(0) });
      const pdf = await loadingTask.promise;
      state.docs.push({
        id: crypto.randomUUID(),
        name: file.name,
        originalBuffer: buffer,
        pdf,
        pages: new Map(),
        edits: new Map(),
      });
    }
    state.activeId = state.docs.at(-1).id;
    renderFileList();
    await renderActiveDoc();
  } catch (error) {
    console.error(error);
    toast("PDF باز نشد");
  } finally {
    setBusy(false);
  }
}

function activeDoc() {
  return state.docs.find((doc) => doc.id === state.activeId);
}

function renderFileList() {
  els.fileList.replaceChildren();
  for (const doc of state.docs) {
    const button = document.createElement("button");
    button.className = `file-item${doc.id === state.activeId ? " active" : ""}`;
    button.type = "button";
    button.innerHTML = `<i data-lucide="file-text"></i><span></span>`;
    button.querySelector("span").textContent = doc.name;
    button.addEventListener("click", async () => {
      state.activeId = doc.id;
      renderFileList();
      await renderActiveDoc();
    });
    els.fileList.append(button);
  }
  createIcons({ icons: { FileText } });
}

async function renderActiveDoc() {
  closeEditor();
  const doc = activeDoc();
  if (!doc) {
    renderEmpty();
    return;
  }

  els.activeName.textContent = doc.name;
  els.emptyState.hidden = true;
  els.pages.replaceChildren();

  const fragment = document.createDocumentFragment();
  for (let pageNumber = 1; pageNumber <= doc.pdf.numPages; pageNumber += 1) {
    const pageEl = await renderPage(doc, pageNumber);
    fragment.append(pageEl);
  }
  els.pages.append(fragment);
}

function renderEmpty() {
  closeEditor();
  els.activeName.textContent = "PDF";
  els.pages.replaceChildren();
  els.emptyState.hidden = false;
}

async function renderPage(doc, pageNumber) {
  const page = await doc.pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: DISPLAY_SCALE });
  const pageEl = document.createElement("article");
  const canvas = document.createElement("canvas");
  const textLayer = document.createElement("div");
  const ctx = canvas.getContext("2d", { alpha: false });

  pageEl.className = "page";
  pageEl.dataset.page = String(pageNumber);
  pageEl.style.width = `${viewport.width}px`;
  pageEl.style.height = `${viewport.height}px`;

  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  textLayer.className = "text-layer";
  textLayer.style.width = `${viewport.width}px`;
  textLayer.style.height = `${viewport.height}px`;

  pageEl.append(canvas, textLayer);
  await page.render({ canvasContext: ctx, viewport }).promise;

  const textContent = await page.getTextContent();
  const items = textContent.items
    .map((item, index) => makeTextBox(item, index, viewport, textContent.styles))
    .filter(Boolean);

  const pageData = { pageNumber, scale: DISPLAY_SCALE, viewport, canvas, textLayer, items };
  doc.pages.set(pageNumber, pageData);

  for (const item of items) {
    const hit = document.createElement("span");
    hit.className = "text-hit";
    hit.tabIndex = 0;
    hit.role = "button";
    hit.style.left = `${item.x}px`;
    hit.style.top = `${item.y}px`;
    hit.style.width = `${item.width}px`;
    hit.style.height = `${item.height}px`;
    hit.title = item.font ? `${item.str} - ${item.font.label}` : item.str;
    hit.addEventListener("click", (event) => {
      event.stopPropagation();
      openEditor(doc, pageData, item);
    });
    hit.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openEditor(doc, pageData, item);
    });
    textLayer.append(hit);
  }

  textLayer.addEventListener("pointerdown", (event) => startManualEdit(event, doc, pageData));

  paintPatches(doc, pageData);
  return pageEl;
}

function startManualEdit(event, doc, pageData) {
  if (!state.addText || event.button !== 0 || event.target !== pageData.textLayer) return;
  event.preventDefault();
  closeEditor();

  const start = pointFromEvent(event, pageData);
  const box = document.createElement("div");
  box.className = "selection-box";
  box.style.left = `${start.x}px`;
  box.style.top = `${start.y}px`;
  pageData.textLayer.append(box);

  state.selection = {
    doc,
    pageData,
    box,
    pointerId: event.pointerId,
    startX: start.x,
    startY: start.y,
    x: start.x,
    y: start.y,
    width: 0,
    height: 0,
    moved: false,
  };

  pageData.textLayer.setPointerCapture(event.pointerId);
  pageData.textLayer.addEventListener("pointermove", updateManualSelection);
  pageData.textLayer.addEventListener("pointerup", finishManualEdit, { once: true });
  pageData.textLayer.addEventListener("pointercancel", cancelManualEdit, { once: true });
}

function updateManualSelection(event) {
  const selection = state.selection;
  if (!selection || event.pointerId !== selection.pointerId) return;

  const point = pointFromEvent(event, selection.pageData);
  const x = Math.min(selection.startX, point.x);
  const y = Math.min(selection.startY, point.y);
  const width = Math.abs(point.x - selection.startX);
  const height = Math.abs(point.y - selection.startY);

  selection.x = x;
  selection.y = y;
  selection.width = width;
  selection.height = height;
  selection.moved = selection.moved || width > 5 || height > 5;
  selection.box.style.left = `${x}px`;
  selection.box.style.top = `${y}px`;
  selection.box.style.width = `${width}px`;
  selection.box.style.height = `${height}px`;
}

function finishManualEdit(event) {
  const selection = state.selection;
  if (!selection || event.pointerId !== selection.pointerId) return;
  selection.pageData.textLayer.releasePointerCapture(event.pointerId);
  selection.pageData.textLayer.removeEventListener("pointermove", updateManualSelection);
  selection.box.remove();
  state.selection = null;

  const width = selection.moved ? Math.max(24, selection.width) : 220;
  const height = selection.moved ? Math.max(18, selection.height) : 32;
  const x = Math.max(0, Math.min(selection.x, selection.pageData.viewport.width - width));
  const y = Math.max(0, Math.min(selection.y, selection.pageData.viewport.height - height));
  const background = sampleBackground(selection.pageData, x, y, width, height);
  const item = {
    id: `manual:${crypto.randomUUID()}`,
    pageNumber: selection.pageData.pageNumber,
    str: "",
    x,
    y,
    width,
    height,
    fontSize: Math.max(12, Math.min(32, height * 0.72)),
    font: resolveFont(state.selectedFont),
    background,
    isNew: true,
    manual: true,
  };

  openEditor(selection.doc, selection.pageData, item);
}

function cancelManualEdit(event) {
  const selection = state.selection;
  if (!selection || event.pointerId !== selection.pointerId) return;
  selection.pageData.textLayer.removeEventListener("pointermove", updateManualSelection);
  selection.box.remove();
  state.selection = null;
}

function pointFromEvent(event, pageData) {
  const rect = pageData.textLayer.getBoundingClientRect();
  const scaleX = pageData.viewport.width / rect.width;
  const scaleY = pageData.viewport.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

function makeTextBox(item, index, viewport, styles) {
  const value = item.str ?? "";
  if (!value.trim()) return null;

  const transform = pdfjsLib.Util.transform(viewport.transform, item.transform);
  const fontHeight = Math.hypot(transform[2], transform[3]) || Math.abs(item.height * viewport.scale) || 10;
  const width = Math.max(4, item.width * viewport.scale);
  const height = Math.max(8, fontHeight);
  const x = transform[4];
  const y = transform[5] - height;

  if (width < 4 || height < 6) return null;

  return {
    id: `text:${index}`,
    pageNumber: null,
    itemIndex: index,
    str: value,
    x,
    y,
    width,
    height,
    fontSize: Math.max(8, height * 0.82),
    font: detectPdfFont(item, styles),
    isNew: false,
  };
}

function editKey(pageNumber, item) {
  return `${pageNumber}:${item.id}`;
}

function openEditor(doc, pageData, item) {
  closeEditor();
  const key = editKey(pageData.pageNumber, item);
  const existing = doc.edits.get(key);
  const editor = document.createElement("form");
  const textarea = document.createElement("textarea");
  const controls = document.createElement("div");
  const fontField = document.createElement("label");
  const editorFontSelect = document.createElement("select");
  const sizeField = document.createElement("label");
  const sizeInput = document.createElement("input");
  const xInput = metricInput("X", existing?.x ?? item.x);
  const yInput = metricInput("Y", existing?.y ?? item.y);
  const wInput = metricInput("W", existing?.width ?? item.width);
  const hInput = metricInput("H", existing?.height ?? item.height);
  const actions = document.createElement("div");
  const boldButton = iconButton("bold", "toggle");
  const confirm = iconButton("check", "confirm");
  const cancel = iconButton("x");
  const initialFontSize = Math.round(existing?.fontSize ?? item.fontSize ?? 16);
  const initialFont = existing?.font ?? item.font ?? resolveFont(state.selectedFont);
  let isBold = Boolean(existing?.bold ?? item.bold);

  editor.className = "editor";
  editor.style.left = `${Math.min(item.x, pageData.viewport.width - 236)}px`;
  editor.style.top = `${Math.min(item.y + item.height + 6, pageData.viewport.height - 120)}px`;
  textarea.value = existing?.value ?? item.str;
  applyTextDirection(textarea);
  textarea.style.fontFamily = fontStack(initialFont.family);
  textarea.style.fontSize = `${initialFontSize}px`;
  textarea.style.fontWeight = isBold ? "700" : "400";
  textarea.title = `Font: ${initialFont.label}`;
  controls.className = "editor-controls";
  fontField.className = "font-field";
  fontField.textContent = "Font";
  editorFontSelect.replaceChildren(
    ...FONT_OPTIONS.map((font, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = font.label;
      return option;
    }),
  );
  editorFontSelect.value = String(fontIndexFor(initialFont));
  sizeField.className = "size-field";
  sizeField.textContent = "Size";
  sizeInput.type = "number";
  sizeInput.min = "6";
  sizeInput.max = "96";
  sizeInput.step = "1";
  sizeInput.value = String(initialFontSize);
  sizeInput.inputMode = "numeric";
  boldButton.type = "button";
  boldButton.title = "Bold";
  boldButton.setAttribute("aria-pressed", String(isBold));
  boldButton.classList.toggle("active", isBold);
  actions.className = "editor-actions";

  const preview = document.createElement("div");
  preview.className = "patch preview-patch";
  pageData.textLayer.append(preview);

  const currentMetrics = () => ({
    ...anchoredMetrics({
      value: textarea.value,
      x: normalizedMetric(xInput.input.value, item.x),
      y: normalizedMetric(yInput.input.value, item.y),
      width: normalizedMetric(wInput.input.value, item.width, 8),
      height: normalizedMetric(hInput.input.value, item.height, 8),
      fontSize: normalizedFontSize(sizeInput.value, initialFontSize),
      font: resolveFont(FONT_OPTIONS[Number(editorFontSelect.value)] ?? initialFont),
      bold: isBold,
    }),
  });

  const updatePreview = () => {
    const metrics = currentMetrics();
    const value = textarea.value;
    const direction = editDirection(value);
    applyTextDirection(textarea);
    textarea.style.fontFamily = fontStack(metrics.font.family);
    textarea.style.fontSize = `${metrics.fontSize}px`;
    textarea.style.fontWeight = metrics.bold ? "700" : "400";
    preview.textContent = value || " ";
    preview.dir = direction;
    preview.style.direction = direction;
    preview.style.textAlign = direction === "rtl" ? "right" : "left";
    preview.style.justifyContent = direction === "rtl" ? "flex-end" : "flex-start";
    positionPatch(preview, metrics, pageData, item.isNew, direction);
    preview.style.top = `${metrics.y - (item.isNew ? 0 : 1)}px`;
    preview.style.height = `${metrics.height + (item.isNew ? 0 : 2)}px`;
    preview.style.background = item.background ? sampleBackground(pageData, metrics.x, metrics.y, metrics.width, metrics.height) : "#fff";
    preview.style.fontFamily = fontStack(metrics.font.family);
    preview.style.fontSize = `${metrics.fontSize}px`;
    preview.style.fontWeight = metrics.bold ? "700" : "400";
  };

  textarea.addEventListener("input", () => {
    updatePreview();
  });

  sizeInput.addEventListener("input", () => {
    updatePreview();
  });

  editorFontSelect.addEventListener("change", () => {
    const font = FONT_OPTIONS[Number(editorFontSelect.value)] ?? AUTO_FONT;
    if (!font.auto) state.fallbackFont = font;
    updatePreview();
  });

  for (const metric of [xInput, yInput, wInput, hInput]) {
    metric.input.addEventListener("input", updatePreview);
  }

  boldButton.addEventListener("click", () => {
    isBold = !isBold;
    boldButton.classList.toggle("active", isBold);
    boldButton.setAttribute("aria-pressed", String(isBold));
    updatePreview();
  });

  editor.addEventListener("submit", (event) => {
    event.preventDefault();
    commitEdit(doc, pageData, item, textarea.value, currentMetrics());
  });

  cancel.addEventListener("click", (event) => {
    event.preventDefault();
    closeEditor();
  });

  textarea.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeEditor();
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      commitEdit(doc, pageData, item, textarea.value, currentMetrics());
    }
  });

  fontField.append(editorFontSelect);
  sizeField.append(sizeInput);
  controls.append(fontField, sizeField, xInput.label, yInput.label, wInput.label, hInput.label);
  actions.append(boldButton, confirm, cancel);
  editor.append(textarea, controls, actions);
  pageData.textLayer.append(editor);
  state.editor = { form: editor, preview };
  updatePreview();
  textarea.focus();
  textarea.select();
  createIcons({ icons: { Bold, Check, X } });
}

function iconButton(icon, className = "") {
  const button = document.createElement("button");
  button.className = `mini-button ${className}`.trim();
  button.type = "submit";
  button.innerHTML = `<i data-lucide="${icon}"></i>`;
  return button;
}

function metricInput(labelText, value) {
  const label = document.createElement("label");
  const input = document.createElement("input");
  label.className = "metric-field";
  label.textContent = labelText;
  input.type = "number";
  input.step = "1";
  input.value = String(Math.round(value));
  input.inputMode = "numeric";
  label.append(input);
  return { label, input };
}

function commitEdit(doc, pageData, item, value, metrics = {}) {
  const key = editKey(pageData.pageNumber, item);
  const cleanValue = value.trimEnd();
  if (!cleanValue && item.isNew) {
    doc.edits.delete(key);
  } else if (cleanValue === item.str && !item.isNew) {
    doc.edits.delete(key);
  } else {
    const anchored = anchoredMetrics({
      value: cleanValue,
      x: metrics.x ?? item.x,
      y: metrics.y ?? item.y,
      width: metrics.width ?? item.width,
      height: metrics.height ?? item.height,
      fontSize: normalizedFontSize(metrics.fontSize, item.fontSize),
      font: metrics.font ?? existingFont(item),
      bold: Boolean(metrics.bold),
    });
    const x = anchored.x;
    const y = metrics.y ?? item.y;
    const width = anchored.width;
    const height = metrics.height ?? item.height;
    doc.edits.set(key, {
      ...item,
      pageNumber: pageData.pageNumber,
      value: cleanValue,
      x,
      y,
      width,
      height,
      direction: editDirection(cleanValue),
      fontSize: anchored.fontSize,
      font: anchored.font,
      bold: anchored.bold,
      background: item.background ? sampleBackground(pageData, x, y, width, height) : item.background,
    });
  }
  closeEditor();
  paintPatches(doc, pageData);
}

function closeEditor() {
  if (state.editor?.form) {
    state.editor.form.remove();
    state.editor.preview?.remove();
  } else {
    state.editor?.remove?.();
  }
  state.editor = null;
}

function paintPatches(doc, pageData) {
  pageData.textLayer.querySelectorAll(".patch").forEach((node) => node.remove());
  const edits = [...doc.edits.values()].filter((edit) => edit.pageNumber === pageData.pageNumber);

  for (const edit of edits) {
    const patch = document.createElement("div");
    patch.className = `patch${edit.isNew ? " new" : ""}`;
    patch.textContent = edit.value;
    const direction = edit.direction ?? "rtl";
    patch.dir = direction;
    patch.style.direction = direction;
    patch.style.textAlign = direction === "rtl" ? "right" : "left";
    positionPatch(patch, edit, pageData, edit.isNew, direction);
    patch.style.top = `${edit.y - (edit.isNew ? 0 : 1)}px`;
    patch.style.height = `${edit.height + (edit.isNew ? 0 : 2)}px`;
    patch.style.background = edit.background ?? (edit.isNew ? "transparent" : "#fff");
    patch.style.fontSize = `${edit.fontSize}px`;
    patch.style.fontFamily = fontStack((edit.font ?? resolveFont(state.selectedFont)).family);
    patch.style.fontWeight = edit.bold ? "700" : "400";
    patch.title = `Font: ${(edit.font ?? resolveFont(state.selectedFont)).label}`;
    patch.style.justifyContent = direction === "rtl" ? "flex-end" : "flex-start";
    patch.addEventListener("pointerdown", (event) => startPatchDrag(event, doc, pageData, edit, patch));
    pageData.textLayer.append(patch);
  }
}

function startPatchDrag(event, doc, pageData, edit, patch) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();

  closeEditor();
  const start = pointFromEvent(event, pageData);
  state.dragEdit = {
    doc,
    pageData,
    edit,
    patch,
    pointerId: event.pointerId,
    startX: start.x,
    startY: start.y,
    originalX: edit.x,
    originalY: edit.y,
    moved: false,
  };

  patch.setPointerCapture(event.pointerId);
  patch.addEventListener("pointermove", updatePatchDrag);
  patch.addEventListener("pointerup", finishPatchDrag, { once: true });
  patch.addEventListener("pointercancel", cancelPatchDrag, { once: true });
}

function updatePatchDrag(event) {
  const drag = state.dragEdit;
  if (!drag || event.pointerId !== drag.pointerId) return;

  const point = pointFromEvent(event, drag.pageData);
  const dx = point.x - drag.startX;
  const dy = point.y - drag.startY;
  drag.moved = drag.moved || Math.abs(dx) > 2 || Math.abs(dy) > 2;
  drag.edit.x = Math.max(0, Math.min(drag.originalX + dx, drag.pageData.viewport.width - drag.edit.width));
  drag.edit.y = Math.max(0, Math.min(drag.originalY + dy, drag.pageData.viewport.height - drag.edit.height));
  positionPatch(drag.patch, drag.edit, drag.pageData, drag.edit.isNew, drag.edit.direction ?? "rtl");
  drag.patch.style.top = `${drag.edit.y - (drag.edit.isNew ? 0 : 1)}px`;
}

function finishPatchDrag(event) {
  const drag = state.dragEdit;
  if (!drag || event.pointerId !== drag.pointerId) return;
  drag.patch.releasePointerCapture(event.pointerId);
  drag.patch.removeEventListener("pointermove", updatePatchDrag);
  state.dragEdit = null;

  if (drag.moved) {
    drag.doc.edits.set(editKey(drag.pageData.pageNumber, drag.edit), drag.edit);
    return;
  }
  openEditor(drag.doc, drag.pageData, drag.edit);
}

function cancelPatchDrag(event) {
  const drag = state.dragEdit;
  if (!drag || event.pointerId !== drag.pointerId) return;
  drag.patch.removeEventListener("pointermove", updatePatchDrag);
  drag.edit.x = drag.originalX;
  drag.edit.y = drag.originalY;
  state.dragEdit = null;
  paintPatches(drag.doc, drag.pageData);
}

async function downloadDoc(doc) {
  setBusy(true);
  try {
    const blob = await exportDoc(doc);
    saveBlob(blob, outputName(doc.name));
    toast("آماده شد");
  } finally {
    setBusy(false);
  }
}

async function exportDoc(doc) {
  if (!doc.edits.size) return new Blob([doc.originalBuffer], { type: "application/pdf" });

  const firstPage = await doc.pdf.getPage(1);
  const firstSize = firstPage.getViewport({ scale: 1 });
  const pdf = new jsPDF({
    unit: "pt",
    format: [firstSize.width, firstSize.height],
    orientation: firstSize.width > firstSize.height ? "landscape" : "portrait",
    compress: true,
  });

  for (let pageNumber = 1; pageNumber <= doc.pdf.numPages; pageNumber += 1) {
    const page = await doc.pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale: EXPORT_SCALE });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });

    canvas.width = Math.ceil(renderViewport.width);
    canvas.height = Math.ceil(renderViewport.height);
    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

    const pageData = doc.pages.get(pageNumber);
    const edits = [...doc.edits.values()].filter((edit) => edit.pageNumber === pageNumber);
    if (pageData && edits.length) {
      for (const edit of edits) {
        drawEdit(ctx, edit, EXPORT_SCALE / pageData.scale);
      }
    }

    if (pageNumber > 1) {
      pdf.addPage(
        [baseViewport.width, baseViewport.height],
        baseViewport.width > baseViewport.height ? "landscape" : "portrait",
      );
    }

    pdf.setPage(pageNumber);
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, baseViewport.width, baseViewport.height);
  }

  return pdf.output("blob");
}

function drawEdit(ctx, edit, ratio) {
  const x = edit.x * ratio;
  const y = edit.y * ratio;
  const width = edit.width * ratio;
  const height = edit.height * ratio;
  const pad = Math.max(2, 2 * ratio);
  const fontSize = Math.max(8, edit.fontSize * ratio);

  ctx.save();
  if (!edit.isNew || edit.background) {
    ctx.fillStyle = edit.background ?? "#ffffff";
    ctx.fillRect(x - pad, y - pad, width + pad * 2, height + pad * 2);
  }

  ctx.fillStyle = "#111111";
  ctx.textBaseline = "middle";
  ctx.direction = edit.direction ?? "rtl";
  ctx.textAlign = edit.direction === "rtl" ? "right" : "left";

  const families = fontStack((edit.font ?? resolveFont(state.selectedFont)).family);
  ctx.beginPath();
  ctx.rect(x - pad, y - pad, width + pad * 2, height + pad * 2);
  ctx.clip();
  ctx.font = `${edit.bold ? "700 " : ""}${fontSize}px ${families}`;

  const textX = edit.direction === "rtl" ? x + width - pad : x + pad;
  ctx.fillText(edit.value, textX, y + height / 2);
  ctx.restore();
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function outputName(name) {
  return name.replace(/\.pdf$/i, "") + "-edited.pdf";
}

function guessDirection(value) {
  if (/[\u0590-\u08ff]/.test(value)) return "rtl";
  if (/[A-Za-z]/.test(value)) return "ltr";
  return "rtl";
}

function editDirection(value) {
  return /[A-Za-z]/.test(value) && !/[\u0590-\u08ff]/.test(value) ? "ltr" : "rtl";
}

function applyTextDirection(element) {
  const direction = editDirection(element.value);
  element.dir = direction;
  element.style.direction = direction;
  element.style.textAlign = direction === "rtl" ? "right" : "left";
}

function normalizedFontSize(value, fallback = 16) {
  const size = Number(value);
  if (!Number.isFinite(size)) return Math.max(6, Math.min(96, Math.round(fallback)));
  return Math.max(6, Math.min(96, Math.round(size)));
}

function normalizedMetric(value, fallback = 0, min = 0) {
  const metric = Number(value);
  if (!Number.isFinite(metric)) return Math.max(min, Math.round(fallback));
  return Math.max(min, Math.round(metric));
}

function anchoredMetrics(metrics) {
  const direction = editDirection(metrics.value);
  const fontSize = normalizedFontSize(metrics.fontSize, 16);
  const font = metrics.font ?? state.fallbackFont;
  const bold = Boolean(metrics.bold);
  const requestedWidth = normalizedMetric(metrics.width, 8, 8);
  const textWidth = measureTextWidth(metrics.value, font, fontSize, bold) + 8;
  const width = direction === "rtl" ? Math.max(requestedWidth, Math.ceil(textWidth)) : requestedWidth;
  const right = metrics.x + requestedWidth;
  return {
    ...metrics,
    x: direction === "rtl" ? Math.round(right - width) : metrics.x,
    width,
    fontSize,
    font,
    bold,
  };
}

function positionPatch(element, metrics, pageData, isNew, direction = "rtl") {
  const inset = isNew ? 0 : 1;
  const width = metrics.width + (isNew ? 0 : 2);
  element.style.width = `${width}px`;
  if (direction === "rtl") {
    element.style.left = "auto";
    element.style.right = `${pageData.viewport.width - (metrics.x + metrics.width) - inset}px`;
  } else {
    element.style.right = "auto";
    element.style.left = `${metrics.x - inset}px`;
  }
}

function measureTextWidth(value, font, fontSize, bold = false) {
  if (!measureTextWidth.canvas) measureTextWidth.canvas = document.createElement("canvas");
  const ctx = measureTextWidth.canvas.getContext("2d");
  ctx.font = `${bold ? "700 " : ""}${fontSize}px ${fontStack(font.family)}`;
  return ctx.measureText(value || " ").width;
}

function sampleBackground(pageData, x, y, width, height) {
  const ctx = pageData.canvas.getContext("2d", { alpha: false });
  const sx = Math.max(0, Math.floor(x));
  const sy = Math.max(0, Math.floor(y));
  const sw = Math.max(1, Math.min(Math.floor(width), pageData.canvas.width - sx));
  const sh = Math.max(1, Math.min(Math.floor(height), pageData.canvas.height - sy));

  try {
    const data = ctx.getImageData(sx, sy, sw, sh).data;
    const samples = [];
    const stride = Math.max(1, Math.floor((sw * sh) / 1600));
    for (let pixel = 0; pixel < data.length; pixel += 4 * stride) {
      const r = data[pixel];
      const g = data[pixel + 1];
      const b = data[pixel + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      samples.push({ r, g, b, luma });
    }
    samples.sort((a, b) => b.luma - a.luma);
    const bright = samples.slice(0, Math.max(1, Math.floor(samples.length * 0.35)));
    const avg = bright.reduce(
      (acc, sample) => {
        acc.r += sample.r;
        acc.g += sample.g;
        acc.b += sample.b;
        return acc;
      },
      { r: 0, g: 0, b: 0 },
    );
    return `rgb(${Math.round(avg.r / bright.length)}, ${Math.round(avg.g / bright.length)}, ${Math.round(avg.b / bright.length)})`;
  } catch {
    return "#ffffff";
  }
}

function existingFont(item) {
  if (!state.selectedFont.auto) return state.selectedFont;
  return item.font ?? state.fallbackFont;
}

function fontStack(family) {
  return `${family ?? state.fallbackFont.family}, Vazirmatn, 'Noto Naskh Arabic', Tahoma, Arial, sans-serif`;
}

function resolveFont(font) {
  if (!font || font.auto) return state.fallbackFont;
  return font;
}

function fontIndexFor(font) {
  if (!font) return 0;
  const index = FONT_OPTIONS.findIndex((option) => option.label === font.label);
  return index >= 0 ? index : 0;
}

function detectPdfFont(item, styles = {}) {
  const raw = [
    item.fontName,
    styles[item.fontName]?.fontFamily,
    styles[item.fontName]?.ascent,
    styles[item.fontName]?.descent,
  ]
    .filter(Boolean)
    .join(" ");
  const normalized = raw
    .replace(/^[A-Z]{6}\+/, "")
    .replace(/[-_]/g, "")
    .toLowerCase();

  const matches = [
    ["iranyekan", "IRANYekan"],
    ["yekanbakh", "Yekan Bakh"],
    ["byekan", "B Yekan"],
    ["yekan", "B Yekan"],
    ["iransans", "IRANSans"],
    ["iran sans", "IRANSans"],
    ["vazirmatn", "Vazirmatn"],
    ["vazir", "Vazir"],
    ["dana", "Dana"],
    ["peyda", "Peyda"],
    ["estedad", "Estedad"],
    ["kalameh", "Kalameh"],
    ["morabba", "Morabba"],
    ["anjoman", "Anjoman"],
    ["shabnam", "Shabnam"],
    ["sahel", "Sahel"],
    ["samim", "Samim"],
    ["tanha", "Tanha"],
    ["parastoo", "Parastoo"],
    ["gandom", "Gandom"],
    ["lalezar", "Lalezar"],
    ["nahid", "Nahid"],
    ["irannastaliq", "IranNastaliq"],
    ["nastaliq", "IranNastaliq"],
    ["bnazanin", "B Nazanin"],
    ["nazanin", "B Nazanin"],
    ["bmitra", "B Mitra"],
    ["mitra", "B Mitra"],
    ["bzar", "B Zar"],
    ["zar", "B Zar"],
    ["btitr", "B Titr"],
    ["titr", "B Titr"],
    ["blotus", "B Lotus"],
    ["lotus", "B Lotus"],
    ["naskh", "Noto Naskh"],
    ["tahoma", "Tahoma"],
  ];
  const matched = matches.find(([token]) => normalized.includes(token));
  if (matched) return FONT_OPTIONS.find((font) => font.label === matched[1]) ?? state.fallbackFont;

  if (normalized.includes("serif") || normalized.includes("times")) {
    return FONT_OPTIONS.find((font) => font.label === "Noto Naskh") ?? state.fallbackFont;
  }
  if (normalized.includes("sans") || normalized.includes("arial") || normalized.includes("helvetica")) {
    return FONT_OPTIONS.find((font) => font.label === "Vazirmatn") ?? state.fallbackFont;
  }
  return null;
}

function initFontMenu() {
  els.fontSelect.replaceChildren(
    ...FONT_OPTIONS.map((font, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = font.label;
      return option;
    }),
  );
  els.fontSelect.value = "0";
  document.documentElement.style.setProperty("--editor-font", fontStack(state.fallbackFont.family));
}

function setBusy(isBusy) {
  document.body.style.cursor = isBusy ? "progress" : "";
  for (const button of document.querySelectorAll("button, label.tool-button")) {
    button.style.pointerEvents = isBusy ? "none" : "";
    button.style.opacity = isBusy ? "0.64" : "";
  }
}

function toast(message) {
  let node = document.querySelector(".status");
  if (!node) {
    node = document.createElement("div");
    node.className = "status";
    document.body.append(node);
  }
  node.textContent = message;
  node.classList.add("visible");
  clearTimeout(state.statusTimer);
  state.statusTimer = window.setTimeout(() => node.classList.remove("visible"), 1800);
}
