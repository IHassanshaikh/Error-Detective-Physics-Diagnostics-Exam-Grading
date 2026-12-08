import fs from "fs/promises";
import path from "path";

/**
 * Pure-Node reader for Word documents (no Python, so it also works on Vercel).
 *
 * Students and examiners use Word in two ways:
 *  - typed solutions / question papers  -> we need the text
 *  - photos or scans of handwriting pasted into the document -> we need the images
 * Both are returned so the vision model can read whichever is present.
 */

export interface WordDocumentContent {
  text: string;
  images: Array<{ mimeType: string; data: string }>; // base64
}

const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};
const MAX_IMAGES = 15;
const MAX_IMAGE_BYTES_TOTAL = 18 * 1024 * 1024;

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

/** Paragraph-preserving text from word/document.xml. */
export function docxXmlToText(xml: string): string {
  const paragraphs = xml.split(/<\/w:p>/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    let line = "";
    const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<m:t(?:\s[^>]*)?>([\s\S]*?)<\/m:t>/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(para))) {
      if (m[0] === "<w:tab/>") line += "\t";
      else if (m[0] === "<w:br/>") line += "\n";
      else line += decodeXmlEntities(m[1] ?? m[2] ?? "");
    }
    if (line.trim()) lines.push(line.trimEnd());
  }
  return lines.join("\n").trim();
}

async function readDocx(buffer: Buffer): Promise<WordDocumentContent> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file("word/document.xml")?.async("string");
  const text = docXml ? docxXmlToText(docXml) : "";

  const images: WordDocumentContent["images"] = [];
  let total = 0;
  const media = Object.keys(zip.files)
    .filter((n) => n.startsWith("word/media/") && IMAGE_MIME[path.extname(n).toLowerCase()])
    // keep document order (image1, image2, ...)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const name of media) {
    if (images.length >= MAX_IMAGES) break;
    const data = await zip.file(name)!.async("nodebuffer");
    if (data.length < 2048) continue; // skip icons / bullets
    if (total + data.length > MAX_IMAGE_BYTES_TOTAL) break;
    total += data.length;
    images.push({ mimeType: IMAGE_MIME[path.extname(name).toLowerCase()], data: data.toString("base64") });
  }
  return { text, images };
}

async function readLegacyDoc(filePath: string): Promise<WordDocumentContent> {
  const WordExtractor = (await import("word-extractor")).default;
  const extractor = new WordExtractor();
  const doc = await extractor.extract(filePath);
  return { text: (doc.getBody() ?? "").trim(), images: [] };
}

/** Returns null when the document has neither readable text nor images. */
export async function readWordDocument(filePath: string): Promise<WordDocumentContent | null> {
  const ext = path.extname(filePath).toLowerCase();
  try {
    const content = ext === ".doc" ? await readLegacyDoc(filePath) : await readDocx(await fs.readFile(filePath));
    if (!content.text && content.images.length === 0) return null;
    return content;
  } catch (err) {
    console.error("Word document read error:", err instanceof Error ? err.message : err);
    return null;
  }
}

export function isWordDocument(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ext === ".docx" || ext === ".doc";
}

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Build Gemini content parts (prompt + document text + embedded images). */
export function wordContentToParts(prompt: string, label: string, content: WordDocumentContent): GeminiPart[] {
  const parts: GeminiPart[] = [];
  const intro = content.images.length
    ? `${prompt}\n\nThe ${label} is a Word document. Its typed text is below${content.text ? "" : " (none)"}, followed by ${content.images.length} embedded image(s) in document order; treat image N as page N.`
    : `${prompt}\n\nThe ${label} is a Word document; its text is below.`;
  parts.push({ text: `${intro}\n\n${label} text:\n${content.text || "(no typed text)"}` });
  for (const img of content.images) parts.push({ inlineData: img });
  return parts;
}
