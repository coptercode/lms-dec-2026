const prisma = require('../../config/prisma');
const { getStorageDriver } = require('../files/storage');

const TEXT_MIME_TYPES = new Set(['text/plain', 'text/csv']);
const MAX_EXTRACT_BYTES = 200 * 1024; // 200 KB cap per text file
const CHUNK_SIZE = 700;
const CHUNK_OVERLAP = 120;
const MAX_CONTEXT_CHARS = 6000;
const MAX_CHUNKS = 6;
const MAX_MATERIALS_SCANNED = 25;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'her', 'was', 'one', 'our',
  'out', 'has', 'had', 'his', 'how', 'its', 'may', 'who', 'did', 'get', 'let', 'put', 'too',
  'use', 'what', 'when', 'where', 'which', 'while', 'with', 'this', 'that', 'from', 'they',
  'them', 'then', 'than', 'have', 'been', 'will', 'your', 'about', 'into', 'more', 'some',
  'does', 'please', 'explain', 'give', 'tell', 'help', 'show', 'make', 'need', 'want',
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function chunkText(text, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP) {
  const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [normalized];

  const chunks = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(normalized.length, start + chunkSize);
    if (end < normalized.length) {
      const lastSpace = normalized.lastIndexOf(' ', end);
      if (lastSpace > start + Math.floor(chunkSize * 0.5)) {
        end = lastSpace;
      }
    }
    const piece = normalized.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function scoreChunk(chunkTextValue, titleText, queryTokens) {
  if (queryTokens.length === 0) return 1;
  const chunkTokenSet = new Set(tokenize(chunkTextValue));
  const titleTokenSet = new Set(tokenize(titleText));

  let score = 0;
  for (const token of queryTokens) {
    if (chunkTokenSet.has(token)) score += 2;
    if (titleTokenSet.has(token)) score += 1;
  }
  return score;
}

async function extractTextFromStoredFile(storedFile) {
  if (!storedFile) {
    return { text: '', extractionStatus: 'external_or_metadata_only' };
  }
  if (!TEXT_MIME_TYPES.has(storedFile.mimeType)) {
    return { text: '', extractionStatus: 'metadata_only_binary_parser_not_configured' };
  }
  try {
    const driver = getStorageDriver(storedFile.storageDriver);
    const buffer = await driver.get(storedFile.storageKey);
    const sliced = buffer.length > MAX_EXTRACT_BYTES ? buffer.subarray(0, MAX_EXTRACT_BYTES) : buffer;
    return {
      text: sliced.toString('utf8').trim(),
      extractionStatus: buffer.length > MAX_EXTRACT_BYTES ? 'extracted_truncated' : 'extracted_text',
    };
  } catch {
    return { text: '', extractionStatus: 'file_unavailable' };
  }
}

function getRagCapabilities() {
  return {
    mode: 'lexical_rag_in_memory',
    supportedTextFormats: Array.from(TEXT_MIME_TYPES),
    binaryParsingConfigured: false,
    embeddingModelConfigured: false,
    vectorSearchConfigured: false,
    note: 'Uses lexical chunk ranking over published school study materials. Plain text/CSV attachments are extracted directly; PDF/Office parsing, embedding models, and pgvector/vector DB search are not yet configured.',
  };
}

/**
 * Retrieves grounded chunks from published StudyMaterial records strictly scoped to
 * the student's school, board, and grade level (prioritizing the selected topic/chapter/subject).
 * Designed with a clean output contract so a future embedding/vector retriever can replace
 * lexical scoring without modifying aiTutor.service.js.
 */
async function retrieveCurriculumContext({
  schoolId,
  boardId,
  gradeLevelId,
  topicId,
  chapterId,
  subjectId,
  query,
  maxContextChars = MAX_CONTEXT_CHARS,
  maxChunks = MAX_CHUNKS,
}) {
  if (!schoolId || !boardId || !gradeLevelId) {
    return {
      chunks: [],
      sources: [],
      totalMaterialsConsidered: 0,
      retrievalMode: 'lexical_rag_in_memory',
      vectorSearchConfigured: false,
    };
  }

  const baseScope = {
    schoolId,
    status: 'published',
    topic: {
      chapter: {
        subject: {
          gradeLevelId,
          gradeLevel: { boardId },
        },
      },
    },
  };

  // Prioritize exact topic, then chapter/subject materials within the student's board & grade
  let materials = [];
  if (topicId) {
    materials = await prisma.studyMaterial.findMany({
      where: { ...baseScope, topicId },
      take: MAX_MATERIALS_SCANNED,
      orderBy: { publishedAt: 'desc' },
      include: {
        topic: { select: { id: true, title: true, chapterId: true } },
        storedFile: {
          select: { id: true, originalName: true, mimeType: true, storageDriver: true, storageKey: true, sizeBytes: true },
        },
      },
    });
  }

  if (materials.length < MAX_MATERIALS_SCANNED && (chapterId || subjectId)) {
    const excludeIds = materials.map((m) => m.id);
    const broaderWhere = {
      ...baseScope,
      ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
      topic: {
        ...(chapterId ? { chapterId } : {}),
        chapter: {
          ...(subjectId ? { subjectId } : {}),
          subject: {
            gradeLevelId,
            gradeLevel: { boardId },
          },
        },
      },
    };
    const extra = await prisma.studyMaterial.findMany({
      where: broaderWhere,
      take: MAX_MATERIALS_SCANNED - materials.length,
      orderBy: { publishedAt: 'desc' },
      include: {
        topic: { select: { id: true, title: true, chapterId: true } },
        storedFile: {
          select: { id: true, originalName: true, mimeType: true, storageDriver: true, storageKey: true, sizeBytes: true },
        },
      },
    });
    materials = materials.concat(extra);
  }

  if (materials.length === 0) {
    return {
      chunks: [],
      sources: [],
      totalMaterialsConsidered: 0,
      retrievalMode: 'lexical_rag_in_memory',
      vectorSearchConfigured: false,
    };
  }

  const queryTokens = tokenize(query);
  const candidateChunks = [];

  for (const mat of materials) {
    const { text: extractedText, extractionStatus } = await extractTextFromStoredFile(mat.storedFile);
    const metaHeader = [
      `Title: ${mat.title}`,
      `Type: ${mat.type}`,
      `Topic: ${mat.topic?.title || 'Unknown'}`,
      mat.description ? `Description: ${mat.description}` : null,
      mat.storedFile?.originalName ? `Attachment: ${mat.storedFile.originalName}` : null,
    ]
      .filter(Boolean)
      .join(' | ');

    const sourceBody = extractedText || mat.description || '';
    const pieces = sourceBody ? chunkText(sourceBody) : [];
    const topicBoost = topicId && mat.topicId === topicId ? 3 : 0;

    if (pieces.length === 0) {
      candidateChunks.push({
        materialId: mat.id,
        title: mat.title,
        type: mat.type,
        topicId: mat.topicId,
        topicTitle: mat.topic?.title || null,
        hasExtractedText: false,
        extractionStatus,
        text: metaHeader,
        score: scoreChunk(metaHeader, mat.title, queryTokens) + topicBoost,
      });
    } else {
      for (const piece of pieces) {
        const combined = `${metaHeader}\n${piece}`;
        candidateChunks.push({
          materialId: mat.id,
          title: mat.title,
          type: mat.type,
          topicId: mat.topicId,
          topicTitle: mat.topic?.title || null,
          hasExtractedText: Boolean(extractedText),
          extractionStatus,
          text: combined,
          score: scoreChunk(piece, `${mat.title} ${mat.topic?.title || ''}`, queryTokens) + topicBoost + (extractedText ? 1 : 0),
        });
      }
    }
  }

  candidateChunks.sort((a, b) => b.score - a.score);

  const selectedChunks = [];
  const sourceMap = new Map();
  let usedChars = 0;

  for (const chunk of candidateChunks) {
    if (selectedChunks.length >= maxChunks) break;
    if (usedChars + chunk.text.length > maxContextChars) {
      const remaining = maxContextChars - usedChars;
      if (remaining < 150) break;
      const truncated = `${chunk.text.slice(0, remaining)}...`;
      selectedChunks.push({ ...chunk, text: truncated });
      usedChars += truncated.length;
    } else {
      selectedChunks.push(chunk);
      usedChars += chunk.text.length;
    }

    if (!sourceMap.has(chunk.materialId)) {
      sourceMap.set(chunk.materialId, {
        materialId: chunk.materialId,
        title: chunk.title,
        type: chunk.type,
        topicId: chunk.topicId,
        topicTitle: chunk.topicTitle,
        hasExtractedText: chunk.hasExtractedText,
        extractionStatus: chunk.extractionStatus,
        score: chunk.score,
      });
    }
  }

  return {
    chunks: selectedChunks,
    sources: Array.from(sourceMap.values()),
    totalMaterialsConsidered: materials.length,
    retrievalMode: 'lexical_rag_in_memory',
    vectorSearchConfigured: false,
  };
}

module.exports = {
  tokenize,
  chunkText,
  scoreChunk,
  getRagCapabilities,
  retrieveCurriculumContext,
};
