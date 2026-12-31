import multer from "multer";
import mammoth from "mammoth";
import AdmZip from "adm-zip";
import { PDFParse } from "pdf-parse";
import { XMLParser } from "fast-xml-parser";
import { randomUUID, createHash } from "node:crypto";
import { writeFile, unlink } from "node:fs/promises";
import path from "node:path";

export const documentUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 1,
        fields: 3,
        fieldSize: 1024,
        parts: 4
    }
}).single("file");

function validateArchive(buffer: Buffer) {

    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();

    if (entries.length > 2000) {
        throw new Error("Archive too complex");
    }

    let total = 0;

    for (const entry of entries) {
        total += entry.header.size;

        if (
            entry.header.size > 20 * 1024 * 1024 ||
            total > 50 * 1024 * 1024
        ) {
            throw new Error("Archive too large");
        }
    }

    return zip;
}

function collectText(value: unknown): string[] {

    if (typeof value === "string") {
        return [value];
    }

    if (Array.isArray(value)) {
        return value.flatMap(collectText);
    }

    if (value && typeof value === "object") {
        return Object.entries(value)
            .flatMap(([key, item]) =>
                key === "a:t"
                    ? collectText(item)
                    : typeof item === "object"
                        ? collectText(item)
                        : []
            );
    }

    return [];
}

export async function extractDocument(
    buffer: Buffer,
    filename: string
) {

    const extension = path.extname(filename).toLowerCase();

    let text = "";
    let type = "";
    let mime = "";

    if (extension === ".pdf") {

        if (!buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
            throw new Error("Invalid PDF");
        }

        const parser = new PDFParse({
            data: new Uint8Array(buffer)
        });

        try {
            const result = await parser.getText();
            text = result.text;
        } finally {
            await parser.destroy();
        }

        type = "PDF";
        mime = "application/pdf";

    } else if (extension === ".docx") {

        const zip = validateArchive(buffer);

        if (!zip.getEntry("word/document.xml")) {
            throw new Error("Invalid Word document");
        }

        const result = await mammoth.extractRawText({
            buffer
        });

        text = result.value;
        type = "DOCX";
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    } else if (extension === ".pptx") {

        const zip = validateArchive(buffer);

        const slides = zip.getEntries()
            .filter(e => /^ppt\/slides\/slide\d+\.xml$/.test(e.entryName))
            .sort((a, b) =>
                Number(a.entryName.match(/slide(\d+)/)?.[1]) -
                Number(b.entryName.match(/slide(\d+)/)?.[1])
            );

        if (!slides.length) {
            throw new Error("Invalid PowerPoint");
        }

        const parser = new XMLParser({
            processEntities: false,
            parseTagValue: false
        });

        text = slides.map((slide, index) => {

            const xml = slide.getData().toString("utf8");

            if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
                throw new Error("Unsupported XML");
            }

            return `Slide ${index + 1}\n` +
                collectText(parser.parse(xml)).join("\n");

        }).join("\n\n");

        type = "PPTX";
        mime = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

    } else {

        throw new Error("Unsupported document format");

    }

    text = text.replace(/\u0000/g, "").trim();

    if (text.length < 20 || text.length > 200000) {
        throw new Error("Unsupported extracted text length");
    }

    return { text, type, mime, extension };
}

export async function storeDocument(
    buffer: Buffer,
    extension: string
) {

    const storageName = randomUUID() + extension;

    const location = path.resolve(
        "private-media/documents",
        storageName
    );

    await writeFile(location, buffer, {
        flag: "wx"
    });

    return {
        storageName,
        checksum: createHash("sha256")
            .update(buffer)
            .digest("hex"),
        cleanup: () => unlink(location).catch(() => {})
    };
}
