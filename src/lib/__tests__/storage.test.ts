import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { resolveUploadValue, saveUploadedFile } from "../storage";

async function docxBytes() {
  const zip = new JSZip();
  zip.file("word/document.xml", "<w:document/>");
  return new Uint8Array(await zip.generateAsync({ type: "arraybuffer" }));
}

describe("upload validation", () => {
  it("accepts a .docx that the browser sent with an empty or generic MIME type", async () => {
    for (const type of ["", "application/octet-stream"]) {
      const saved = await saveUploadedFile(new File([await docxBytes()], "answer.docx", { type }), "answerSheets", {
        persist: false,
      });
      expect(saved.mimeType).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      expect(saved.pageCount).toBeNull();
    }
  });

  it("still rejects a file whose contents do not match its extension", async () => {
    await expect(
      saveUploadedFile(new File(["not a pdf"], "sheet.pdf", { type: "application/pdf" }), "answerSheets", { persist: false })
    ).rejects.toThrow(/do not match/);
  });

  it("rejects a disallowed type even with a generic MIME", async () => {
    await expect(
      saveUploadedFile(new File(["x"], "script.exe", { type: "application/octet-stream" }), "answerSheets", { persist: false })
    ).rejects.toThrow(/allowed/);
  });

  it("only accepts direct-upload references inside the uploader's own folder", async () => {
    const foreign = `blob:${JSON.stringify({ pathname: "incoming/other-user/a.pdf", name: "a.pdf" })}`;
    await expect(resolveUploadValue(foreign, "me")).rejects.toThrow(/Invalid uploaded file reference/);
    expect(await resolveUploadValue("plain text", "me")).toBeNull();
    expect(await resolveUploadValue(null, "me")).toBeNull();
  });
});
