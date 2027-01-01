// Real PPTX presentation extractor using JSZip.
// Extracts slide sequence, headings, bullet points, speaker notes, and embedded image metadata.
// Legacy binary .ppt is intentionally NOT claimed as supported.
import JSZip from "jszip";

const MAX_SLIDES = 120;
const MAX_XML_BYTES = 2 * 1024 * 1024;

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

function extractParagraphsFromXml(xml) {
  const paragraphs = [];
  const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g;
  let pMatch;
  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pXml = pMatch[1];
    const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
    const parts = [];
    let tMatch;
    while ((tMatch = tRegex.exec(pXml)) !== null) {
      const txt = decodeXmlEntities(tMatch[1]);
      if (txt) parts.push(txt);
    }
    const line = parts.join("").replace(/\s+/g, " ").trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs;
}

export async function extractPptx(buffer) {
  if (!buffer || buffer.length < 4) {
    throw new Error("Empty or invalid PPTX buffer");
  }
  // Verify ZIP magic bytes (PK\x03\x04)
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || (buffer[2] !== 0x03 && buffer[2] !== 0x05)) {
    throw new Error("File signature does not match PPTX (OOXML ZIP) format. Legacy binary .ppt is not supported.");
  }

  const zip = await JSZip.loadAsync(buffer);
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)[1], 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)[1], 10);
      return numA - numB;
    })
    .slice(0, MAX_SLIDES);

  if (slideEntries.length === 0) {
    throw new Error("No slides found inside PPTX archive.");
  }

  const imageEntries = Object.keys(zip.files).filter((name) =>
    /^ppt\/media\/.+\.(png|jpe?g|gif|svg|webp)$/i.test(name)
  );

  const slides = [];
  const allTextParts = [];

  for (const slidePath of slideEntries) {
    const slideNum = parseInt(slidePath.match(/slide(\d+)\.xml/i)[1], 10);
    const file = zip.files[slidePath];
    const xml = await file.async("string");
    if (xml.length > MAX_XML_BYTES) continue;

    const paragraphs = extractParagraphsFromXml(xml);
    const title = paragraphs[0] || `Slide ${slideNum}`;
    const bullets = paragraphs.slice(1);

    // Extract speaker notes if present
    let notes = "";
    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    if (zip.files[notesPath]) {
      const notesXml = await zip.files[notesPath].async("string");
      const noteParas = extractParagraphsFromXml(notesXml).filter((p) => !/^\d+$/.test(p));
      notes = noteParas.join(" ").trim();
    }

    slides.push({
      slideNumber: slideNum,
      title: title.slice(0, 160),
      bullets: bullets.slice(0, 20),
      notes: notes.slice(0, 1200),
      text: [title, ...bullets, notes].filter(Boolean).join("\n"),
    });

    allTextParts.push(`## Slide ${slideNum}: ${title}`);
    if (bullets.length) {
      allTextParts.push(bullets.map((b) => `- ${b}`).join("\n"));
    }
    if (notes) {
      allTextParts.push(`Notes: ${notes}`);
    }
  }

  return {
    format: "pptx",
    slideCount: slides.length,
    embeddedImagesCount: imageEntries.length,
    embeddedImageNames: imageEntries.slice(0, 30).map((n) => n.split("/").pop()),
    slides,
    text: allTextParts.join("\n\n"),
  };
}
