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

const MIME_BY_EXTENSION: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Browsers (notably on Windows) often send Word files with an empty or generic type. */
const GENERIC_MIME_TYPES = new Set(["", "application/octet-stream", "binary/octet-stream", "application/zip", "application/x-zip-compressed"]);

export function mimeTypeForExtension(ext: string): string | undefined {
  return MIME_BY_EXTENSION[ext.toLowerCase()];
}

/* ------------------------------------------------------------------ */
/* Persistent object storage (Vercel Blob). Serverless instances each  */
/* have their own /tmp, so on Vercel every file must also live in Blob */
/* and be pulled back on demand by whichever instance needs it.        */
/* ------------------------------------------------------------------ */

/**
 * A connected Vercel Blob store authenticates either with OIDC (BLOB_STORE_ID, the
 * default when a store is connected to a project) or with BLOB_READ_WRITE_TOKEN.
 * The SDK picks whichever is present.
 */
export function isBlobStorageEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.BLOB_STORE_ID?.trim());
}

/** Browser -> Blob uploads (files over ~4.5 MB) need the read-write token to sign client tokens. */
export function isDirectUploadEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

/** Upload prefix for files sent straight from the browser to Blob (bypasses the 4.5 MB request limit). */
export const INCOMING_BLOB_PREFIX = "incoming/";

async function putBlob(key: string, data: Buffer, contentType: string): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(key, data, {
    access: "private",
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

async function readBlob(key: string): Promise<Buffer | null> {
  const { get } = await import("@vercel/blob");
  const result = await get(key, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200) return null;
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

/** Copy a locally written storage file (e.g. a preprocessed image) to persistent storage. */
export async function persistStorageFile(relativePath: string): Promise<void> {
  if (!isBlobStorageEnabled()) return;
  const abs = resolveStoragePath(relativePath);
  const data = await fs.readFile(abs);
  const ext = path.extname(abs).toLowerCase();
  await putBlob(getCanonicalRelativeStoragePath(relativePath), data, MIME_BY_EXTENSION[ext] ?? "application/octet-stream");
}

/**
 * Return a local absolute path for a stored file, downloading it from persistent
 * storage when this instance does not have it. Throws when the file is missing everywhere.
 */
export async function materializeStorageFile(relativePath: string): Promise<string> {
  const abs = resolveStoragePath(relativePath);
  try {
    await fs.access(abs);
    return abs;
  } catch {
    // not on this instance
  }
  if (!isBlobStorageEnabled()) {
    throw new Error("STORED_FILE_MISSING");
  }
  const data = await readBlob(getCanonicalRelativeStoragePath(relativePath));
  if (!data) throw new Error("STORED_FILE_MISSING");
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, data);
  return abs;
}

/**
 * Read an upload field that is either a multipart File or a reference
 * ("blob:<pathname>") to a file the browser uploaded directly to Blob.
 */
export async function resolveUploadValue(value: FormDataEntryValue | null, ownerPrefix: string): Promise<File | null> {
  if (value instanceof File) return value;
  if (typeof value !== "string" || !value.startsWith("blob:")) return null;
  let ref: { pathname?: string; name?: string; type?: string };
  try {
    ref = JSON.parse(value.slice(5));
  } catch {
    return null;
  }
  const pathname = String(ref.pathname ?? "");
  // Only accept files this user uploaded through /api/uploads.
  if (!pathname.startsWith(`${INCOMING_BLOB_PREFIX}${ownerPrefix}/`) || pathname.includes("..")) {
    throw new Error("Invalid uploaded file reference.");
  }
  if (!isDirectUploadEnabled()) throw new Error("Direct uploads are not configured.");
  const data = await readBlob(pathname);
  if (!data) throw new Error("Uploaded file could not be found. Please upload it again.");
  const name = path.basename(String(ref.name ?? pathname)).slice(0, 200);
  const { del } = await import("@vercel/blob");
  del(pathname).catch(() => undefined); // temporary copy; the permanent one is written by saveUploadedFile
  return new File([new Uint8Array(data)], name, { type: String(ref.type ?? "") });
}

export async function resolveUploadValues(values: FormDataEntryValue[], ownerPrefix: string): Promise<File[]> {
  const files: File[] = [];
  for (const v of values) {
    const f = await resolveUploadValue(v, ownerPrefix);
    if (f) files.push(f);
  }
  return files;
}

export async function saveUploadedFile(
  file: File,
  subdir: "answerSheets" | "extractedImages" = "answerSheets",
  options: { persist?: boolean } = {}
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
  const declared = (file.type || "").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) || !(ALLOWED_MIME_TYPES.has(declared) || GENERIC_MIME_TYPES.has(declared))) {
    throw new Error("Only JPG, PNG, PDF and DOC/DOCX files are allowed.");
  }
  // The extension + magic bytes decide the type; never trust a generic browser MIME.
  const mimeType = MIME_BY_EXTENSION[ext];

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
  if (options.persist !== false && isBlobStorageEnabled()) {
    await putBlob(relativePath, buffer, mimeType);
  }
  return {
    relativePath,
    absolutePath,
    originalName: path.basename(file.name),
    mimeType,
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
