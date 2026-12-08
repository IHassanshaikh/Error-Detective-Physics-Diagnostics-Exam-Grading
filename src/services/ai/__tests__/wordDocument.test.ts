import { describe, expect, it } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import JSZip from "jszip";
import { docxXmlToText, readWordDocument, wordContentToParts } from "../wordDocument";

const PNG_1x1 = Buffer.from(
  "89504E470D0A1A0A0000000D4948445200000001000000010806000000" +
    "1F15C4890000000D49444154789C6300010000000500010D0A2DB40000000049454E44AE426082",
  "hex"
);

async function makeDocx(xmlBody: string, images: Record<string, Buffer> = {}): Promise<string> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${xmlBody}</w:body></w:document>`
  );
  for (const [name, data] of Object.entries(images)) zip.file(`word/media/${name}`, data);
  const file = path.join(os.tmpdir(), `wd-${Date.now()}-${Math.random().toString(36).slice(2)}.docx`);
  await fs.writeFile(file, await zip.generateAsync({ type: "nodebuffer" }));
  return file;
}

describe("Word document reader", () => {
  it("keeps paragraphs and decodes entities", () => {
    const xml =
      '<w:p><w:r><w:t>F = m a</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">a = 20/5 </w:t></w:r><w:r><w:t>= 4 m/s&#178; &amp; done</w:t></w:r></w:p>';
    expect(docxXmlToText(xml)).toBe("F = m a\na = 20/5 = 4 m/s² & done");
  });

  it("reads typed text from a .docx without Python", async () => {
    const file = await makeDocx("<w:p><w:r><w:t>Q1 (a) P(A) = 0.25</w:t></w:r></w:p>");
    const content = await readWordDocument(file);
    expect(content?.text).toBe("Q1 (a) P(A) = 0.25");
    expect(content?.images).toHaveLength(0);
  });

  it("returns pasted photos of handwriting as images, skipping tiny icons", async () => {
    const bigPng = Buffer.concat([PNG_1x1, Buffer.alloc(4096)]);
    const file = await makeDocx("", { "image2.png": bigPng, "image1.png": bigPng, "icon.png": PNG_1x1 });
    const content = await readWordDocument(file);
    expect(content?.text).toBe("");
    expect(content?.images).toHaveLength(2);
    const parts = wordContentToParts("PROMPT", "student solution", content!);
    expect(parts).toHaveLength(3);
    expect("text" in parts[0] && parts[0].text).toContain("2 embedded image(s)");
  });

  it("returns null for an empty or corrupt document", async () => {
    expect(await readWordDocument(await makeDocx(""))).toBeNull();
    const bad = path.join(os.tmpdir(), `bad-${Date.now()}.docx`);
    await fs.writeFile(bad, "PK not really a zip");
    expect(await readWordDocument(bad)).toBeNull();
  });
});
