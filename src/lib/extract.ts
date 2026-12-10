// Turns a source file into what the reader needs, in the browser. Text files,
// Word and PDFs with text become plain text. Images and scanned PDFs (no text
// to extract) are kept as pictures for the model to read directly; images are
// scaled down first. PDF via pdf.js, Word via mammoth (loaded when first needed).

import type { Source } from "../types";
import type { SourceMedia } from "../../shared/api";
import { MAX_SCANNED_BYTES, MAX_SCANNED_PAGES, MAX_SOURCE_CHARS } from "../../shared/sources";

export const ACCEPT =
  ".pdf,.docx,.txt,.md,.markdown,.text,.png,.jpg,.jpeg,.webp,.gif," +
  "application/pdf,text/plain,text/markdown,image/png,image/jpeg,image/webp,image/gif";

export class ExtractError extends Error {}

export type Extracted = { text: string; kind: Source["kind"]; truncated: boolean; media?: SourceMedia };

const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "gif"];
/** Longest side Claude reads at full detail; bigger images only cost more. */
const IMAGE_MAX_SIDE = 1568;
/** A PDF averaging fewer letters a page than this is treated as scanned. */
const SCANNED_CHARS_PER_PAGE = 60;
const PAGE_MARK = /\[page \d+\]/g;

const HEIC =
  'iPhone HEIC photos can\'t be opened here. Export it as JPG (or set the camera to "Most Compatible") and add that.';

export async function extractText(file: File): Promise<Extracted> {
  const ext = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  let kind: Source["kind"];
  let raw: string;
  if (ext === "heic" || ext === "heif" || /hei[cf]/.test(file.type)) {
    throw new ExtractError(HEIC);
  } else if (IMAGE_EXT.includes(ext) || file.type.startsWith("image/")) {
    return { text: "", kind: "image", truncated: false, media: await imageMedia(file) };
  } else if (ext === "pdf" || file.type === "application/pdf") {
    kind = "pdf";
    const pdf = await pdfText(file);
    const letters = pdf.text.replace(PAGE_MARK, "").replace(/\s+/g, "").length;
    if (letters < SCANNED_CHARS_PER_PAGE * pdf.pages) return scannedPdf(file, pdf.pages);
    raw = pdf.text;
  } else if (ext === "docx") {
    kind = "docx";
    raw = await docxText(file);
  } else if (["txt", "md", "markdown", "text"].includes(ext) || file.type.startsWith("text/")) {
    kind = "text";
    raw = await file.text();
  } else if (ext === "doc") {
    throw new ExtractError("Old .doc files can't be read. Save it as .docx or PDF first.");
  } else {
    throw new ExtractError("Only PDF, Word (.docx), text, Markdown and image (PNG, JPG, WebP, GIF) files can be added.");
  }
  const text = cleanText(raw);
  if (text.replace(PAGE_MARK, "").trim().length < 40) throw new ExtractError("The file has no text in it.");
  return capText(text, kind);
}

/** For pasted text. */
export function fromPaste(raw: string): Extracted {
  return capText(cleanText(raw), "paste");
}

function capText(text: string, kind: Source["kind"]): Extracted {
  const truncated = text.length > MAX_SOURCE_CHARS;
  return { text: truncated ? text.slice(0, MAX_SOURCE_CHARS) : text, kind, truncated };
}

/** Normalizes line ends and spacing; rejoins words hyphenated across lines. */
export function cleanText(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/­/g, "") // soft hyphens
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2")
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A scanned PDF goes to the model whole, so it can read the page images. */
async function scannedPdf(file: File, pages: number): Promise<Extracted> {
  if (pages > MAX_SCANNED_PAGES) {
    throw new ExtractError(
      `This PDF is scanned (no text in it) and has ${pages} pages; scanned PDFs can be read up to ${MAX_SCANNED_PAGES} pages. Split it, or run it through OCR first.`,
    );
  }
  if (file.size > MAX_SCANNED_BYTES) {
    throw new ExtractError(
      `This PDF is scanned (no text in it) and over ${Math.round(MAX_SCANNED_BYTES / 1e6)} MB. Split it, or run it through OCR first.`,
    );
  }
  return {
    text: "",
    kind: "pdf",
    truncated: false,
    media: { type: "application/pdf", data: toBase64(new Uint8Array(await file.arrayBuffer())), pages },
  };
}

/** Scales the image so its longest side is at most IMAGE_MAX_SIDE, as JPEG. */
async function imageMedia(file: File): Promise<SourceMedia> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ExtractError("The image couldn't be opened.");
  }
  try {
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    if (w < 200 && h < 200) throw new ExtractError("The image is too small to read.");
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // transparent PNGs: text on white, not black
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    if (!blob) throw new ExtractError("The image couldn't be opened.");
    return { type: "image/jpeg", data: toBase64(new Uint8Array(await blob.arrayBuffer())) };
  } finally {
    bitmap.close();
  }
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function pdfText(file: File): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist");
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let pdf;
  try {
    pdf = await task.promise;
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    throw new ExtractError(name === "PasswordException" ? "The PDF is password-protected." : "The PDF couldn't be opened.");
  }
  const pages: string[] = [];
  let total = 0;
  for (let i = 1; i <= pdf.numPages && total <= MAX_SOURCE_CHARS; i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    let s = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      s += item.str + (item.hasEOL ? "\n" : " ");
    }
    // Page markers let the reader give page numbers for quotes.
    pages.push(`[page ${i}]\n${s}`);
    total += s.length;
  }
  const count = pdf.numPages;
  await task.destroy();
  return { text: pages.join("\n\n"), pages: count };
}

async function docxText(file: File): Promise<string> {
  const mammoth = (await import("mammoth")).default;
  try {
    const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return r.value;
  } catch {
    throw new ExtractError("The Word file couldn't be opened.");
  }
}
