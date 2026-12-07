import fs from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { countPdfPages } from "./pdf";

export const STORAGE_ROOT =
  process.env.VERCEL === "1"
    ? path.join(os.tmpdir(), "error-detective-storage")
    : path.resolve(process.cwd(), "storage");

export const STORAGE_DIRS = {
  answerSheets: path.join(STORAGE_ROOT, "answer-sheets"),
  extractedImages: path.join(STORAGE_ROOT, "extracted-images"),
  reports: path.join(STORAGE_ROOT, "reports"),
};

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".pdf", ".doc", ".docx"]);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

function checkMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 4) return false;
  if (ext === ".png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === ".pdf") {
    return buffer.subarray(0, 4).toString("ascii") === "%PDF";
  }
  if (ext === ".docx") {
    return buffer[0] === 0x50 && buffer[1] === 0x4b; // ZIP/OOXML
  }
  if (ext === ".doc") {
    return buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
  }
  return false;
}

export async function ensureStorageDirs(): Promise<void> {
  await Promise.all([
    fs.mkdir(STORAGE_DIRS.answerSheets, { recursive: true }),
    fs.mkdir(STORAGE_DIRS.extractedImages, { recursive: true }),
    fs.mkdir(STORAGE_DIRS.reports, { recursive: true }),
  ]);
}

export async function saveUploadedFile(
  file: File,
  subdir: "answerSheets" | "extractedImages" = "answerSheets"
): Promise<{
  relativePath: string;
  absolutePath: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  pageCount: number | null;
}> {
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File size must be between 1 byte and 15 MB.");
  }

  const ext = path.extname(file.name).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error("Only JPG, PNG, PDF and DOC/DOCX files are allowed.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!checkMagicBytes(buffer, ext)) {
    throw new Error("File contents do not match the declared file extension.");
  }

  await ensureStorageDirs();
  const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
  const targetDir = STORAGE_DIRS[subdir];
  const absolutePath = path.join(targetDir, safeName);
  await fs.writeFile(absolutePath, buffer);

  const relativePath = path.relative(STORAGE_ROOT, absolutePath).replace(/\\/g, "/");
  return {
    relativePath,
    absolutePath,
    originalName: path.basename(file.name),
    mimeType: file.type,
    fileSize: file.size,
    pageCount: ext === ".pdf" ? countPdfPages(buffer) : ext === ".docx" || ext === ".doc" ? null : 1,
  };
}

export function resolveStoragePath(relativePath: string): string {
  const normalized = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");
  const resolved = path.resolve(STORAGE_ROOT, normalized);
  // Compare with a trailing separator so "/storage-evil" cannot masquerade as "/storage".
  if (resolved !== STORAGE_ROOT && !resolved.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error("Invalid storage path.");
  }
  return resolved;
}

export function getCanonicalRelativeStoragePath(relativePath: string): string {
  const resolved = resolveStoragePath(relativePath);
  return path.relative(STORAGE_ROOT, resolved).replace(/\\/g, "/");
}
