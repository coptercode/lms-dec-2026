const { z } = require('zod');
const { AppError } = require('../../utils/errors');

const QUESTION_TYPES = [
  'mcq',
  'multiple_select',
  'fill_in_the_blank',
  'matching',
  'numerical',
  'short_answer',
  'long_answer',
];

const SUBJECTIVE_TYPES = new Set(['short_answer', 'long_answer']);
const DEFAULT_NUMERIC_TOLERANCE = 1e-4;

function normalizeText(val) {
  return String(val ?? '').trim().toLowerCase();
}

function isPlainObject(val) {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function parseStrictFiniteNumber(val) {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function countWords(text) {
  const trimmed = String(text ?? '').trim();
  if (trimmed === '') return 0;
  return trimmed.split(/\s+/).length;
}

const nonEmptyTrimmedString = z
  .string()
  .trim()
  .min(1, 'Value cannot be empty')
  .max(1000, 'Value is too long');

const optionsArraySchema = z
  .array(nonEmptyTrimmedString)
  .min(2, 'At least 2 options are required')
  .max(50, 'At most 50 options are allowed')
  .superRefine((opts, ctx) => {
    const seen = new Set();
    for (let i = 0; i < opts.length; i++) {
      const norm = normalizeText(opts[i]);
      if (seen.has(norm)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [i],
          message: `Duplicate option "${opts[i]}"`,
        });
      }
      seen.add(norm);
    }
  });

const matchingOptionsSchema = z
  .object({
    left: z.array(nonEmptyTrimmedString).min(1, 'Matching left side must be non-empty').max(50),
    right: z.array(nonEmptyTrimmedString).min(1, 'Matching right side must be non-empty').max(50),
  })
  .strict()
  .superRefine((obj, ctx) => {
    for (const side of ['left', 'right']) {
      const seen = new Set();
      obj[side].forEach((item, idx) => {
        const norm = normalizeText(item);
        if (seen.has(norm)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [side, idx],
            message: `Duplicate entry "${item}" in matching.${side}`,
          });
        }
        seen.add(norm);
      });
    }
  });

const matchingMapSchema = z
  .record(z.string(), z.string())
  .superRefine((map, ctx) => {
    const entries = Object.entries(map);
    if (entries.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Matching mapping must contain at least one pair',
      });
      return;
    }
    const seenKeys = new Set();
    for (const [k, v] of entries) {
      const nk = normalizeText(k);
      const nv = normalizeText(v);
      if (!nk) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Matching key cannot be empty' });
      } else if (seenKeys.has(nk)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate matching key "${k}" (case-insensitive)`,
        });
      }
      seenKeys.add(nk);
      if (!nv) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Matching value for "${k}" cannot be empty`,
        });
      }
    }
  });

const numericValueSchema = z
  .union([z.number(), z.string()])
  .refine((val) => parseStrictFiniteNumber(val) !== null, {
    message: 'Must be a valid finite number',
  });

/**
 * Strict per-question-type validation for create and merged update payloads.
 * Returns { valid: true } or { valid: false, errors: string[] }.
 */
function validateQuestionFields(question) {
  const errors = [];
  const {
    questionType,
    options,
    correctAnswer,
    marks,
    negativeMarks,
    partialCredit,
    numericTolerance,
    numericUnit,
    maxWords,
    maxChars,
  } = question;

  if (!QUESTION_TYPES.includes(questionType)) {
    return { valid: false, errors: [`Unsupported questionType: ${questionType}`] };
  }

  if (typeof marks !== 'number' || !Number.isFinite(marks) || marks <= 0) {
    errors.push('marks must be a positive finite number');
  }

  if (negativeMarks !== null && negativeMarks !== undefined) {
    if (typeof negativeMarks !== 'number' || !Number.isFinite(negativeMarks) || negativeMarks < 0) {
      errors.push('negativeMarks must be a non-negative finite number');
    } else if (SUBJECTIVE_TYPES.has(questionType) && negativeMarks > 0) {
      errors.push('negativeMarks is not supported on subjective questions');
    } else if (typeof marks === 'number' && negativeMarks > marks) {
      errors.push('negativeMarks cannot exceed question marks');
    }
  }

  const allowPartial = questionType === 'multiple_select' || questionType === 'matching';
  if (partialCredit === true && !allowPartial) {
    errors.push(`partialCredit is not supported for questionType "${questionType}"`);
  }

  if (questionType !== 'numerical') {
    if (numericTolerance !== null && numericTolerance !== undefined) {
      errors.push('numericTolerance is only allowed for numerical questions');
    }
    if (numericUnit !== null && numericUnit !== undefined && String(numericUnit).trim() !== '') {
      errors.push('numericUnit is only allowed for numerical questions');
    }
  }

  if (!SUBJECTIVE_TYPES.has(questionType)) {
    if (maxWords !== null && maxWords !== undefined) {
      errors.push('maxWords is only allowed for short_answer and long_answer questions');
    }
    if (maxChars !== null && maxChars !== undefined) {
      errors.push('maxChars is only allowed for short_answer and long_answer questions');
    }
  }

  switch (questionType) {
    case 'mcq': {
      const optRes = optionsArraySchema.safeParse(options);
      if (!optRes.success) {
        errors.push(`mcq options invalid: ${optRes.error.issues.map((i) => i.message).join('; ')}`);
      }
      const ansRes = nonEmptyTrimmedString.safeParse(correctAnswer);
      if (!ansRes.success) {
        errors.push('mcq requires exactly one non-empty string correctAnswer');
      } else if (optRes.success) {
        const optionSet = new Set(optRes.data.map(normalizeText));
        if (!optionSet.has(normalizeText(ansRes.data))) {
          errors.push('mcq correctAnswer must match one of the provided options');
        }
      }
      break;
    }

    case 'multiple_select': {
      const optRes = optionsArraySchema.safeParse(options);
      if (!optRes.success) {
        errors.push(`multiple_select options invalid: ${optRes.error.issues.map((i) => i.message).join('; ')}`);
      }
      const ansRes = z.array(nonEmptyTrimmedString).min(1, 'At least one correct answer is required').safeParse(correctAnswer);
      if (!ansRes.success) {
        errors.push(`multiple_select correctAnswer invalid: ${ansRes.error.issues.map((i) => i.message).join('; ')}`);
      } else {
        const seen = new Set();
        for (const item of ansRes.data) {
          const norm = normalizeText(item);
          if (seen.has(norm)) {
            errors.push(`multiple_select correctAnswer contains duplicate value "${item}"`);
          }
          seen.add(norm);
        }
        if (optRes.success) {
          const optionSet = new Set(optRes.data.map(normalizeText));
          for (const item of ansRes.data) {
            if (!optionSet.has(normalizeText(item))) {
              errors.push(`multiple_select correctAnswer "${item}" must match one of the provided options`);
            }
          }
        }
      }
      break;
    }

    case 'fill_in_the_blank': {
      if (options !== null && options !== undefined) {
        errors.push('fill_in_the_blank does not accept options');
      }
      const singleRes = nonEmptyTrimmedString.safeParse(correctAnswer);
      const arrRes = z.array(nonEmptyTrimmedString).min(1).max(50).safeParse(correctAnswer);
      if (!singleRes.success && !arrRes.success) {
        errors.push('fill_in_the_blank correctAnswer must be a non-empty string or non-empty array of accepted answer strings');
      }
      break;
    }

    case 'matching': {
      let parsedOptions = null;
      if (options !== null && options !== undefined) {
        const optRes = matchingOptionsSchema.safeParse(options);
        if (!optRes.success) {
          errors.push(`matching options invalid: ${optRes.error.issues.map((i) => i.message).join('; ')}`);
        } else {
          parsedOptions = optRes.data;
        }
      }
      const mapRes = matchingMapSchema.safeParse(correctAnswer);
      if (!mapRes.success) {
        errors.push(`matching correctAnswer invalid: ${mapRes.error.issues.map((i) => i.message).join('; ')}`);
      } else if (parsedOptions) {
        const leftSet = new Set(parsedOptions.left.map(normalizeText));
        const rightSet = new Set(parsedOptions.right.map(normalizeText));
        for (const [k, v] of Object.entries(mapRes.data)) {
          if (!leftSet.has(normalizeText(k))) {
            errors.push(`matching correctAnswer key "${k}" must exist in options.left`);
          }
          if (!rightSet.has(normalizeText(v))) {
            errors.push(`matching correctAnswer value "${v}" must exist in options.right`);
          }
        }
      }
      break;
    }

    case 'numerical': {
      if (options !== null && options !== undefined) {
        errors.push('numerical does not accept options');
      }
      const numRes = numericValueSchema.safeParse(correctAnswer);
      if (!numRes.success) {
        errors.push('numerical correctAnswer must be a valid finite number');
      }
      if (numericTolerance !== null && numericTolerance !== undefined) {
        if (typeof numericTolerance !== 'number' || !Number.isFinite(numericTolerance) || numericTolerance < 0) {
          errors.push('numericTolerance must be a non-negative finite number');
        }
      }
      if (numericUnit !== null && numericUnit !== undefined) {
        const unitRes = z.string().trim().min(1).max(40).safeParse(numericUnit);
        if (!unitRes.success) {
          errors.push('numericUnit must be a non-empty string up to 40 characters');
        }
      }
      break;
    }

    case 'short_answer':
    case 'long_answer': {
      if (options !== null && options !== undefined) {
        errors.push(`${questionType} does not accept options`);
      }
      const maxWordLimit = questionType === 'short_answer' ? 2000 : 10000;
      const maxCharLimit = questionType === 'short_answer' ? 20000 : 50000;
      if (maxWords !== null && maxWords !== undefined) {
        if (!Number.isInteger(maxWords) || maxWords < 1 || maxWords > maxWordLimit) {
          errors.push(`${questionType} maxWords must be an integer between 1 and ${maxWordLimit}`);
        }
      }
      if (maxChars !== null && maxChars !== undefined) {
        if (!Number.isInteger(maxChars) || maxChars < 1 || maxChars > maxCharLimit) {
          errors.push(`${questionType} maxChars must be an integer between 1 and ${maxCharLimit}`);
        }
      }
      if (correctAnswer !== null && correctAnswer !== undefined) {
        const maxRefLen = questionType === 'short_answer' ? 4000 : 10000;
        const refRes = z.string().max(maxRefLen).safeParse(correctAnswer);
        if (!refRes.success) {
          errors.push(`${questionType} correctAnswer (reference answer) must be a string up to ${maxRefLen} characters`);
        }
      }
      break;
    }

    default:
      break;
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return { valid: true };
}

function assertValidQuestion(question) {
  const result = validateQuestionFields(question);
  if (!result.valid) {
    throw new AppError(400, result.errors.join('; '));
  }
}

/**
 * Validates a student answer payload against the question type and limits.
 * Empty/null/undefined answers are allowed and treated as skipped (0 marks, no negative penalty).
 * Type-malformed payloads or subjective answers exceeding configured limits throw AppError(400).
 */
function validateStudentAnswer(question, answer) {
  if (answer === null || answer === undefined) {
    return;
  }

  switch (question.questionType) {
    case 'mcq':
      if (typeof answer !== 'string') {
        throw new AppError(400, `Invalid answer format for mcq question ${question.id}: expected string`);
      }
      if (answer.length > 1000) {
        throw new AppError(400, `Answer too long for mcq question ${question.id}`);
      }
      break;

    case 'multiple_select':
      if (!Array.isArray(answer) || answer.some((item) => typeof item !== 'string' || item.length > 1000)) {
        throw new AppError(400, `Invalid answer format for multiple_select question ${question.id}: expected array of strings`);
      }
      break;

    case 'fill_in_the_blank':
      if (typeof answer !== 'string') {
        throw new AppError(400, `Invalid answer format for fill_in_the_blank question ${question.id}: expected string`);
      }
      if (answer.length > 1000) {
        throw new AppError(400, `Answer too long for fill_in_the_blank question ${question.id}`);
      }
      break;

    case 'matching':
      if (!isPlainObject(answer)) {
        throw new AppError(400, `Invalid answer format for matching question ${question.id}: expected object mapping`);
      }
      for (const [k, v] of Object.entries(answer)) {
        if (k.length > 1000 || (v !== null && v !== undefined && typeof v !== 'string' && typeof v !== 'number')) {
          throw new AppError(400, `Invalid matching entry for question ${question.id}`);
        }
      }
      break;

    case 'numerical': {
      if (isPlainObject(answer)) {
        const keys = Object.keys(answer);
        if (keys.length === 0) {
          return; // Empty object treated as blank
        }
        if (keys.some((k) => k !== 'value' && k !== 'unit')) {
          throw new AppError(400, `Invalid answer object for numerical question ${question.id}: only value and unit are allowed`);
        }
        if (answer.value !== null && answer.value !== undefined && answer.value !== '') {
          if (parseStrictFiniteNumber(answer.value) === null) {
            throw new AppError(400, `Invalid numerical value for question ${question.id}`);
          }
        }
        if (answer.unit !== null && answer.unit !== undefined && typeof answer.unit !== 'string') {
          throw new AppError(400, `Invalid unit for numerical question ${question.id}`);
        }
        return;
      }
      if (typeof answer === 'string' && answer.trim() === '') {
        return; // Blank string allowed (grades as unanswered / 0)
      }
      if (parseStrictFiniteNumber(answer) === null) {
        throw new AppError(400, `Invalid answer format for numerical question ${question.id}: expected finite number`);
      }
      break;
    }

    case 'short_answer':
    case 'long_answer': {
      if (typeof answer !== 'string') {
        throw new AppError(400, `Invalid answer format for ${question.questionType} question ${question.id}: expected string`);
      }
      const defaultMaxChars = question.questionType === 'short_answer' ? 20000 : 50000;
      const charLimit = question.maxChars ?? defaultMaxChars;
      if (answer.length > charLimit) {
        throw new AppError(
          400,
          `Answer exceeds maximum character limit (${charLimit}) for question ${question.id}`
        );
      }
      if (question.maxWords !== null && question.maxWords !== undefined) {
        const wc = countWords(answer);
        if (wc > question.maxWords) {
          throw new AppError(
            400,
            `Answer exceeds maximum word limit (${question.maxWords}) for question ${question.id}`
          );
        }
      }
      break;
    }

    default:
      break;
  }
}

module.exports = {
  QUESTION_TYPES,
  SUBJECTIVE_TYPES,
  DEFAULT_NUMERIC_TOLERANCE,
  normalizeText,
  isPlainObject,
  parseStrictFiniteNumber,
  countWords,
  validateQuestionFields,
  assertValidQuestion,
  validateStudentAnswer,
};
