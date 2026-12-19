import {
  getDocumentProxy,
  getMeta,
  getResolvedPDFJS,
  type StructuredTextItem,
} from "unpdf";

export const MAX_RESUME_PDF_PAGES = 20;
export const MAX_RESUME_EXTRACTED_TEXT_CHARS = 100_000;

const TINY_FONT_SIZE = 1.5;
const NEAR_BACKGROUND_LUMINANCE = 0.92;
const LOW_CONTRAST_RATIO = 1.2;
const ZERO_WIDTH_AND_CONTROLS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\u2060\uFEFF]/g;

export class PdfLimitError extends Error {
  constructor(
    message: string,
    readonly code: "PAGE_LIMIT" | "TEXT_LIMIT",
  ) {
    super(message);
    this.name = "PdfLimitError";
  }
}

export class PdfExtractError extends Error {
  constructor(
    message: string,
    readonly code: "ENCRYPTED" | "MALFORMED",
  ) {
    super(message);
    this.name = "PdfExtractError";
  }
}

export type PdfHiddenTextReport = {
  found: boolean;
  charCount: number;
  itemCount: number;
};

export type PdfExtractionQuality = {
  charCount: number;
  pageCount: number;
  isLikelyIncomplete: boolean;
  hints: string[];
  hiddenText: PdfHiddenTextReport;
};

type FillColor = { r: number; g: number; b: number };

type VisibleRun = {
  text: string;
  hidden: boolean;
};

/**
 * Heuristic check for PDFs where text extraction missed headers, contact blocks, etc.
 * Used to tell the AI that the input may be partial — not to reject the upload.
 */
export function assessPdfExtractionQuality(
  text: string,
  pageCount: number,
  hiddenText: PdfHiddenTextReport = { found: false, charCount: 0, itemCount: 0 },
): PdfExtractionQuality {
  const trimmed = text.trim();
  const hints: string[] = [];

  if (trimmed.length < 200) hints.push("very_little_text");
  if (pageCount > 0 && trimmed.length / pageCount < 400) {
    hints.push("low_text_per_page");
  }
  if (!/[@\u0040]/.test(trimmed) && !/\+?\d[\d\s().-]{7,}/.test(trimmed)) {
    hints.push("no_contact_patterns");
  }
  if (!/\b(education|university|college|b\.?tech|b\.?sc|m\.?sc|mba|ph\.?d|bachelor|master)\b/i.test(trimmed)) {
    hints.push("no_education_keywords");
  }
  if (/^[\s]*(?:summary|profile|objective|experience|skills)\b/i.test(trimmed)) {
    hints.push("starts_mid_resume");
  }
  if (hiddenText.found) hints.push("hidden_text_removed");

  return {
    charCount: trimmed.length,
    pageCount,
    isLikelyIncomplete: hints.filter((hint) => hint !== "hidden_text_removed").length >= 2,
    hints,
    hiddenText,
  };
}

function classifyPdfError(error: unknown): PdfExtractError {
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  if (
    /password/i.test(name)
    || /password/i.test(message)
    || /encrypted/i.test(message)
  ) {
    return new PdfExtractError(
      "This PDF is encrypted. Upload an unlocked, text-based resume PDF.",
      "ENCRYPTED",
    );
  }
  return new PdfExtractError(
    "This PDF is malformed or could not be read. Upload a valid resume PDF.",
    "MALFORMED",
  );
}

function stripInvisibleCharacters(value: string): string {
  return value.replace(ZERO_WIDTH_AND_CONTROLS, "");
}

function luminance(color: FillColor): number {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

function contrastRatio(a: number, b: number): number {
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

function isNearBackground(color: FillColor | null): boolean {
  if (!color) return false;
  const lum = luminance(color);
  if (lum >= NEAR_BACKGROUND_LUMINANCE) return true;
  return contrastRatio(lum, 1) < LOW_CONTRAST_RATIO;
}

function cmykToRgb(c: number, m: number, y: number, k: number): FillColor {
  return {
    r: (1 - c) * (1 - k),
    g: (1 - m) * (1 - k),
    b: (1 - y) * (1 - k),
  };
}

function channel(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return n > 1 ? n / 255 : n;
}

function colorFromArgs(args: unknown): FillColor | null {
  if (typeof args === "string" && /^#([0-9a-f]{6})$/i.test(args)) {
    return {
      r: Number.parseInt(args.slice(1, 3), 16) / 255,
      g: Number.parseInt(args.slice(3, 5), 16) / 255,
      b: Number.parseInt(args.slice(5, 7), 16) / 255,
    };
  }
  if (!Array.isArray(args) || args.length === 0) return null;
  if (typeof args[0] === "string") return colorFromArgs(args[0]);
  if (args.length === 1) {
    const gray = channel(args[0]);
    return { r: gray, g: gray, b: gray };
  }
  if (args.length >= 4) {
    return cmykToRgb(channel(args[0]), channel(args[1]), channel(args[2]), channel(args[3]));
  }
  return {
    r: channel(args[0]),
    g: channel(args[1]),
    b: channel(args[2]),
  };
}

function glyphText(glyphs: unknown): string {
  if (!Array.isArray(glyphs)) return "";
  let text = "";
  for (const glyph of glyphs) {
    if (typeof glyph === "string") {
      text += glyph;
      continue;
    }
    if (glyph && typeof glyph === "object" && "unicode" in glyph) {
      const unicode = (glyph as { unicode?: unknown }).unicode;
      if (typeof unicode === "string") text += unicode;
    }
  }
  return text;
}

async function pageFillColors(page: {
  getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[] }>;
}): Promise<Array<FillColor | null>> {
  const pdfjs = await getResolvedPDFJS();
  const ops = pdfjs.OPS as Record<string, number>;
  const list = await page.getOperatorList();
  const colors: Array<FillColor | null> = [];
  let current: FillColor = { r: 0, g: 0, b: 0 };

  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    const args = list.argsArray[i];
    if (
      fn === ops.setFillRGBColor
      || fn === ops.setFillGray
      || fn === ops.setFillCMYKColor
      || fn === ops.setFillColor
      || fn === ops.setFillColorN
    ) {
      current = colorFromArgs(args) ?? current;
    } else if (
      fn === ops.showText
      || fn === ops.showSpacedText
      || fn === ops.nextLineShowText
      || fn === ops.nextLineSetSpacingShowText
    ) {
      const glyphs = Array.isArray(args) ? args[0] : args;
      const text = glyphText(glyphs);
      if (text) colors.push(current);
    }
  }
  return colors;
}

function itemOutsidePage(
  item: StructuredTextItem,
  view: number[],
): boolean {
  const xMin = view[0] ?? 0;
  const yMin = view[1] ?? 0;
  const xMax = view[2] ?? 0;
  const yMax = view[3] ?? 0;
  const right = item.x + Math.max(item.width, 0);
  const top = item.y + Math.max(item.height, item.fontSize, 0);
  return right < xMin || item.x > xMax || top < yMin || item.y > yMax;
}

function toStructuredItem(item: {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}): StructuredTextItem | null {
  if (item.str == null) return null;
  const transform = item.transform ?? [1, 0, 0, 1, 0, 0];
  const c = transform[2] ?? 0;
  const d = transform[3] ?? 1;
  return {
    str: item.str,
    x: transform[4] ?? 0,
    y: transform[5] ?? 0,
    width: item.width ?? 0,
    height: item.height ?? 0,
    fontSize: Math.hypot(c, d),
    fontFamily: "",
    dir: "ltr",
    hasEOL: Boolean(item.hasEOL),
  };
}

function joinVisibleRuns(runs: VisibleRun[]): { visible: string; hiddenChars: number; hiddenItems: number } {
  let visible = "";
  let hiddenChars = 0;
  let hiddenItems = 0;
  for (const run of runs) {
    const cleaned = stripInvisibleCharacters(run.text);
    if (run.hidden) {
      hiddenChars += cleaned.replace(/\s+/g, "").length || cleaned.length;
      if (cleaned.trim()) hiddenItems += 1;
      continue;
    }
    visible += cleaned;
  }
  return { visible, hiddenChars, hiddenItems };
}

async function extractVisiblePdf(buffer: Buffer, limits: {
  maxPages: number;
  maxChars: number;
}): Promise<{
  pages: string[];
  pageCount: number;
  hiddenText: PdfHiddenTextReport;
  metadataText: string;
}> {
  if (/\/Encrypt\b/.test(buffer.subarray(0, Math.min(buffer.length, 2_000_000)).toString("latin1"))) {
    throw new PdfExtractError(
      "This PDF is encrypted. Upload an unlocked, text-based resume PDF.",
      "ENCRYPTED",
    );
  }

  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buffer), {
      password: "",
      stopAtErrors: true,
    });
  } catch (error) {
    throw classifyPdfError(error);
  }

  const pageCount = pdf.numPages ?? 0;
  if (pageCount > limits.maxPages) {
    throw new PdfLimitError(
      `PDF must contain at most ${limits.maxPages} pages`,
      "PAGE_LIMIT",
    );
  }

  let metadataText = "";
  try {
    const meta = await getMeta(pdf);
    metadataText = Object.values(meta.info ?? {})
      .filter((value) => typeof value === "string")
      .join(" ");
  } catch {
    metadataText = "";
  }

  const pages: string[] = [];
  let joinedLength = 0;
  // PDF Info fields (Author, Creator, Producer, dates) are ordinary file
  // metadata. They are scanned separately and kept out of the AI prompt,
  // but they are not hidden page content and must not trip the review gate.
  let hiddenChars = 0;
  let hiddenItems = 0;

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const view = Array.isArray(page.view) ? page.view : [0, 0, 612, 792];
    const content = await page.getTextContent();
    const items = content.items
      .map((item) => toStructuredItem(item as {
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
        hasEOL?: boolean;
      }))
      .filter((item): item is StructuredTextItem => item != null && item.str !== "");

    let colors: Array<FillColor | null> = [];
    try {
      colors = await pageFillColors(page);
    } catch {
      colors = [];
    }

    const annotations = await page.getAnnotations().catch(() => []);
    for (const annotation of annotations) {
      const annotationText = [
        annotation?.contents,
        annotation?.title,
        annotation?.alternativeText,
      ]
        .filter((value) => typeof value === "string")
        .join(" ");
      if (annotationText.trim()) {
        hiddenChars += annotationText.replace(/\s+/g, "").length;
        hiddenItems += 1;
      }
    }

    const runs: VisibleRun[] = items.map((item, index) => {
      const tiny = item.fontSize > 0 && item.fontSize < TINY_FONT_SIZE;
      const zeroSize = item.fontSize === 0 || (item.height === 0 && item.width === 0 && item.str.trim() !== "");
      const hidden =
        tiny
        || zeroSize
        || itemOutsidePage(item, view)
        || isNearBackground(colors[index] ?? null);
      const text = `${item.str}${item.hasEOL ? "\n" : ""}`;
      return { text, hidden };
    });

    const extracted = joinVisibleRuns(runs);
    hiddenChars += extracted.hiddenChars;
    hiddenItems += extracted.hiddenItems;

    const body = extracted.visible.trim();
    if (!body) continue;

    const pageText = `--- Page ${pageNumber} of ${pageCount} ---\n${body}`;
    joinedLength += pageText.length + (pages.length > 0 ? 2 : 0);
    if (joinedLength > limits.maxChars) {
      throw new PdfLimitError(
        `Extracted PDF text must be at most ${limits.maxChars} characters`,
        "TEXT_LIMIT",
      );
    }
    pages.push(pageText);
  }

  return {
    pages,
    pageCount,
    metadataText,
    hiddenText: {
      found: hiddenChars > 0 || hiddenItems > 0,
      charCount: hiddenChars,
      itemCount: hiddenItems,
    },
  };
}

/**
 * Extract raw text from a PDF buffer without using AI.
 * Page markers help the model understand layout when sections span pages.
 */
export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  const extracted = await extractVisiblePdf(buffer, {
    maxPages: MAX_RESUME_PDF_PAGES,
    maxChars: MAX_RESUME_EXTRACTED_TEXT_CHARS,
  });
  return extracted.pages.join("\n\n");
}

export async function extractTextAndQualityFromPdf(
  buffer: Buffer,
  limits: {
    maxPages?: number;
    maxChars?: number;
  } = {},
): Promise<{ text: string; quality: PdfExtractionQuality; metadataText: string }> {
  const maxPages = limits.maxPages ?? MAX_RESUME_PDF_PAGES;
  const maxChars = limits.maxChars ?? MAX_RESUME_EXTRACTED_TEXT_CHARS;
  const extracted = await extractVisiblePdf(buffer, { maxPages, maxChars });
  const joined = extracted.pages.join("\n\n");
  return {
    text: joined,
    metadataText: extracted.metadataText,
    quality: assessPdfExtractionQuality(joined, extracted.pageCount, extracted.hiddenText),
  };
}