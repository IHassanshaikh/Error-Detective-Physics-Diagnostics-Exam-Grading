"use client";

/**
 * Browser-side upload helper.
 *
 * Vercel serverless functions reject request bodies above ~4.5 MB (HTTP 413).
 * To stay under that limit we:
 *  1. shrink large photos (phone pictures are often 5-12 MB) before upload, and
 *  2. send big PDFs / Word files straight to private Blob storage, passing the
 *     API route only a small reference ("blob:{...}") instead of the bytes.
 */

const REQUEST_BUDGET_BYTES = 4 * 1024 * 1024; // keep multipart bodies safely under Vercel's 4.5 MB cap
const DIRECT_UPLOAD_THRESHOLD = 1.5 * 1024 * 1024;
const IMAGE_COMPRESS_THRESHOLD = 1.5 * 1024 * 1024;
const MAX_IMAGE_EDGE = 2400;

export const ACCEPTED_UPLOAD_TYPES = ".pdf,.doc,.docx,.jpg,.jpeg,.png";

let directUploadState: Promise<{ enabled: boolean; userId: string | null }> | null = null;

function getDirectUploadState() {
  if (!directUploadState) {
    directUploadState = (async () => {
      try {
        const [cfg, me] = await Promise.all([
          fetch("/api/uploads").then((r) => (r.ok ? r.json() : { enabled: false })),
          fetch("/api/auth/me").then((r) => (r.ok ? r.json() : { user: null })),
        ]);
        const userId = me?.user?.userId ?? null;
        return { enabled: Boolean(cfg?.enabled) && Boolean(userId), userId };
      } catch {
        return { enabled: false, userId: null };
      }
    })();
  }
  return directUploadState;
}

function formatMb(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Re-encode a large JPG/PNG photo as a JPEG no larger than MAX_IMAGE_EDGE px on its long side. */
async function compressImage(file: File): Promise<File> {
  const isImage = /^image\/(jpe?g|png)$/i.test(file.type) || /\.(jpe?g|png)$/i.test(file.name);
  if (!isImage || file.size <= IMAGE_COMPRESS_THRESHOLD || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#FFFFFF"; // PNG transparency -> white paper
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.(png|jpe?g)$/i, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function guessType(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === "doc") return "application/msword";
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return "application/octet-stream";
}

async function uploadDirect(file: File, userId: string): Promise<string> {
  const { upload } = await import("@vercel/blob/client");
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-120) || "upload";
  const contentType = guessType(file);
  const result = await upload(`incoming/${userId}/${safeName}`, file, {
    access: "private",
    handleUploadUrl: "/api/uploads",
    contentType,
    multipart: file.size > 8 * 1024 * 1024,
  });
  return `blob:${JSON.stringify({ pathname: result.pathname, name: file.name, type: contentType })}`;
}

/**
 * Append files to a FormData under `field`, compressing photos and routing large files
 * through direct Blob upload so the request never exceeds the serverless size limit.
 * Throws an Error with a user-friendly message when that is impossible.
 */
export interface UploadBudget {
  /** Bytes already placed inline in the same request. */
  used: number;
}

export async function appendUploads(
  form: FormData,
  field: string,
  files: File[],
  budget: UploadBudget = { used: 0 }
): Promise<void> {
  const prepared = await Promise.all(files.map(compressImage));
  const totalBytes = budget.used + prepared.reduce((sum, f) => sum + f.size, 0);

  const needsDirect = totalBytes > REQUEST_BUDGET_BYTES;
  const state = needsDirect || prepared.some((f) => f.size > DIRECT_UPLOAD_THRESHOLD)
    ? await getDirectUploadState()
    : { enabled: false, userId: null };

  let inlineBytes = budget.used;
  for (const file of prepared) {
    if (state.enabled && state.userId && file.size > DIRECT_UPLOAD_THRESHOLD) {
      form.append(field, await uploadDirect(file, state.userId));
    } else {
      inlineBytes += file.size;
      form.append(field, file, file.name);
    }
  }

  budget.used = inlineBytes;
  if (inlineBytes > REQUEST_BUDGET_BYTES) {
    throw new Error(
      `These files add up to ${formatMb(inlineBytes)}, but a single upload can be at most ${formatMb(
        REQUEST_BUDGET_BYTES
      )}. Upload fewer files at a time, or compress the PDF (e.g. scan at 150 dpi).`
    );
  }
}

export async function appendUpload(form: FormData, field: string, file: File, budget?: UploadBudget): Promise<void> {
  return appendUploads(form, field, [file], budget);
}
