import { config } from "./config.js";

export const ICON_KEYS = [
  "sun", "water", "leaf", "plant", "gas", "oxygen", "food",
  "idea", "book", "atom", "wave", "shield", "lock", "globe", "rocket", "chart",
];

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were", "have", "has",
  "had", "not", "but", "into", "their", "they", "them", "been", "being", "will", "would",
  "could", "should", "which", "when", "where", "what", "who", "whom", "whose", "why", "how",
  "about", "more", "some", "than", "then", "also", "very", "such", "many", "most", "each",
  "other", "over", "under", "between", "through", "during", "before", "after", "only", "own",
  "does", "did", "can", "may", "might", "must", "its", "our", "your", "you", "all", "any",
  "use", "used", "using", "make", "makes", "made", "take", "takes", "like", "just", "well",
  "because", "while", "both", "same", "these", "those", "here", "there", "one", "two", "three",
]);

function splitSentences(text) {
  return String(text || "")
    .replace(/\r/g, " ")
    .replace(/\n+/g, ". ")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 18);
}

function extractKeywords(text, limit = 8) {
  const counts = new Map();
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
  for (const w of words) {
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([w]) => w);
}

function pickIconForText(text) {
  const t = String(text || "").toLowerCase();
  if (/sun|light|solar|energy|photon|star|bright|heat/.test(t)) return "sun";
  if (/water|h2o|ocean|rain|liquid|river|drop/.test(t)) return "water";
  if (/leaf|leaves|chlorophyll|green/.test(t)) return "leaf";
  if (/plant|tree|cell|biology|grow|forest|photosynthesis/.test(t)) return "plant";
  if (/carbon|co2|gas|smoke|air|atmosphere/.test(t)) return "gas";
  if (/oxygen|o2|breath|bubble|release/.test(t)) return "oxygen";
  if (/glucose|sugar|food|starch|molecule|fuel/.test(t)) return "food";
  if (/atom|electron|proton|quantum|nucleus|chemistry|force|gravity|newton/.test(t)) return "atom";
  if (/wave|prism|spectrum|frequency|sound|optics|refract|mirror|lens/.test(t)) return "wave";
  if (/shield|security|defense|protect|cyber|attack|threat|firewall|audit/.test(t)) return "shield";
  if (/lock|password|encrypt|hash|auth|token|mfa|2fa|secret|key|csrf/.test(t)) return "lock";
  if (/world|silk|trade|history|empire|map|globe|earth|trade|route|century/.test(t)) return "globe";
  if (/rocket|space|orbit|speed|velocity|motion|launch|future/.test(t)) return "rocket";
  if (/data|graph|chart|stat|number|algorithm|tree|sort|search|binary|code/.test(t)) return "chart";
  if (/book|read|study|history|write|lesson|story|learn|note/.test(t)) return "book";
  return "idea";
}

function titleCase(str) {
  return String(str || "")
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

async function tryOllamaJson(prompt) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(config.ollamaTimeoutMs, 20000));
  try {
    const res = await fetch(`${config.ollamaUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.ollamaModel,
        prompt,
        format: "json",
        stream: true,
        options: { num_ctx: 8192 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    let buffer = "";
    let answer = "";
    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines.filter(Boolean)) {
        const part = JSON.parse(line);
        if (part.error) return null;
        answer += part.response || "";
      }
    }
    return JSON.parse(answer);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generatePodcastScript(title, content) {
  const ollamaPrompt = `You are creating a lively 2-host educational podcast script for curious Grades 9-12 high school students (similar to NotebookLM Audio Overview).
Hosts: Maya (curious, energetic questioner) and Arjun (clear, friendly science/subject explainer who uses everyday analogies).
Strict rules: Stay 100% faithful to the source text. Create 8 to 10 short alternating turns (1-3 sentences each).
Reply ONLY as JSON: {"title":"","summary":"","turns":[{"speaker":"Maya","text":""},{"speaker":"Arjun","text":""}]}
Source Title: ${title}
Source Text: ${String(content).slice(0, 6000)}`;

  const ai = await tryOllamaJson(ollamaPrompt);
  if (ai?.turns?.length >= 4) {
    return {
      provider: `ollama:${config.ollamaModel}`,
      title: ai.title || `${title} — Deep Dive Podcast`,
      summary: ai.summary || `A conversational high school study overview of ${title}.`,
      turns: ai.turns.slice(0, 12).map((t, i) => ({
        speaker: String(t.speaker || (i % 2 === 0 ? "Maya" : "Arjun")),
        text: String(t.text || "").trim(),
      })).filter((t) => t.text),
    };
  }

  // Smart deterministic fallback tailored for Grades 9-12 students
  const sentences = splitSentences(content);
  const keywords = extractKeywords(content, 6);
  const primary = sentences.slice(0, 6);
  const turns = [
    {
      speaker: "Maya",
      text: `Hey everyone, welcome back to CurioVault Audio Studio! Today we are unpacking ${title}. Arjun, why should a high school student actually care about this topic?`,
    },
    {
      speaker: "Arjun",
      text: `Great question, Maya! ${primary[0] || `${title} explains a core principle you see working around you every single day.`} Once you picture how the pieces connect, it stops feeling like memorization and starts making total sense.`,
    },
  ];

  if (primary[1]) {
    turns.push({
      speaker: "Maya",
      text: `Okay, break that down for us step by step. What is the very first thing happening here?`,
    });
    turns.push({
      speaker: "Arjun",
      text: `Think of it like a tiny team working together. ${primary[1]}${primary[2] ? " " + primary[2] : ""}`,
    });
  }

  if (primary[3] || keywords.length > 0) {
    const kwList = keywords.slice(0, 3).join(", ");
    turns.push({
      speaker: "Maya",
      text: `Ooh, that analogy helps so much! Which key terms should we definitely lock into memory for our next quiz?`,
    });
    turns.push({
      speaker: "Arjun",
      text: `Keep your eyes on ${kwList || title}. ${primary[3] || ""}${primary[4] ? " " + primary[4] : ""}`.trim(),
    });
  }

  if (primary[5]) {
    turns.push({
      speaker: "Maya",
      text: `And what is the big payoff or final result of the whole process?`,
    });
    turns.push({
      speaker: "Arjun",
      text: `Here is the awesome part: ${primary[5]} That is why exams love asking how each step depends on the one before it!`,
    });
  }

  turns.push({
    speaker: "Maya",
    text: `Before we wrap up, try pausing and explaining ${title} in your own words to a friend — or test yourself with the flashcards and quiz right beside this player. Stay curious, and see you in the next episode!`,
  });

  return {
    provider: "curiovault-local-ai",
    title: `${title} — Deep Dive Podcast`,
    summary: `Two-host conversational overview covering key ideas${keywords.length ? `: ${keywords.slice(0, 4).join(", ")}` : ""}.`,
    turns,
  };
}

export async function generateVideoScenes(title, content) {
  const ollamaPrompt = `You teach students of Grades 9 to 12. Turn this lesson into 6 to 8 vivid, clear explainer video scenes.
Use simple words and relatable everyday examples. Stay strictly faithful to the lesson.
Reply ONLY as JSON: {"scenes":[{"title":"","caption":"one crisp sentence","narration":"2 to 3 spoken sentences","objects":[{"icon":"one of ${ICON_KEYS.join(", ")}","label":"1 to 3 words"}]}]}
Source Title: ${title}
Source Text: ${String(content).slice(0, 6000)}`;

  const ai = await tryOllamaJson(ollamaPrompt);
  const valid = (ai?.scenes || []).filter((s) => s.title && s.caption && s.narration);
  if (valid.length >= 3) {
    return {
      provider: `ollama:${config.ollamaModel}`,
      scenes: valid.slice(0, 8).map((s) => ({
        title: String(s.title).slice(0, 46),
        caption: String(s.caption).slice(0, 140),
        narration: String(s.narration).slice(0, 500),
        objects: (Array.isArray(s.objects) ? s.objects : [])
          .slice(0, 4)
          .map((o) => ({
            icon: ICON_KEYS.includes(o.icon) ? o.icon : pickIconForText(o.label),
            label: String(o.label || "Concept").slice(0, 20),
          })),
      })),
    };
  }

  // Smart deterministic storyboard builder
  const sentences = splitSentences(content);
  const keywords = extractKeywords(content, 10);
  const scenes = [
    {
      title: String(title).slice(0, 46),
      caption: sentences[0] || `Let us explore how ${title} works step by step.`,
      narration: `Welcome to this visual lesson on ${title}. ${sentences[0] || "Let us break this concept down into simple, memorable parts."}`,
      objects: (keywords.slice(0, 3).length ? keywords.slice(0, 3) : ["Overview", "Key Idea"]).map((k) => ({
        icon: pickIconForText(k),
        label: titleCase(k).slice(0, 18),
      })),
    },
  ];

  // Pair remaining sentences into crisp visual concept slides (up to 6 total slides)
  const rest = sentences.slice(1);
  for (let i = 0; i < rest.length && scenes.length < 5; i += 2) {
    const pair = rest.slice(i, i + 2);
    const combined = pair.join(" ");
    const slideKws = extractKeywords(combined, 3);
    const slideTitle = slideKws[0] ? `Step ${scenes.length}: ${titleCase(slideKws[0])}` : `Key Concept ${scenes.length}`;
    scenes.push({
      title: slideTitle.slice(0, 46),
      caption: pair[0].slice(0, 130),
      narration: combined.slice(0, 420),
      objects: (slideKws.length ? slideKws : ["Process", "Result"]).map((k) => ({
        icon: pickIconForText(`${k} ${combined}`),
        label: titleCase(k).slice(0, 18),
      })),
    });
  }

  scenes.push({
    title: "Quick Recap & Curiosity Spark",
    caption: `Key terms to remember: ${keywords.slice(0, 4).map(titleCase).join(", ") || title}`,
    narration: `Awesome work! To remember ${title} for your exam, recall these core terms: ${keywords.slice(0, 4).join(", ") || title}. Now try explaining this in one sentence or jump into the practice quiz!`,
    objects: [
      { icon: "book", label: "Review Notes" },
      { icon: "idea", label: "Ask Why" },
      { icon: "chart", label: "Try the Quiz" },
    ],
  });

  return {
    provider: "curiovault-local-ai",
    scenes,
  };
}

export async function generateStudyPack(title, content) {
  const sentences = splitSentences(content);
  const keywords = extractKeywords(content, 8);

  const ollamaPrompt = `Create a student study pack for Grades 9-12 from the lesson below. Stay faithful to the source text.
Reply ONLY as JSON: {"summary":"","whyItMatters":"","keyTerms":[{"term":"","definition":""}],"flashcards":[{"front":"","back":""}],"quiz":[{"question":"","options":["","","",""],"correctIndex":0,"explanation":""}],"curiosityPrompts":[""]}
Source Title: ${title}
Source Text: ${String(content).slice(0, 6000)}`;

  const ai = await tryOllamaJson(ollamaPrompt);
  if (ai?.summary && Array.isArray(ai.flashcards) && ai.flashcards.length >= 3) {
    return {
      provider: `ollama:${config.ollamaModel}`,
      ...ai,
      generatedAt: new Date().toISOString(),
    };
  }

  // Deterministic source-grounded Study Pack
  const keyTerms = keywords.slice(0, 6).map((kw) => {
    const match = sentences.find((s) => s.toLowerCase().includes(kw)) || sentences[0] || `Core concept related to ${title}.`;
    return { term: titleCase(kw), definition: match };
  });

  const flashcards = keyTerms.map((kt) => ({
    front: `What role does "${kt.term}" play in ${title}?`,
    back: kt.definition,
  }));

  if (flashcards.length < 4 && sentences.length > 0) {
    flashcards.push({
      front: `In one clear sentence, summarize ${title}.`,
      back: sentences[0],
    });
  }

  // Build 4-5 grounded practice MCQ questions directly from sentences
  const allTerms = keywords.map(titleCase);
  const quiz = sentences.slice(0, 5).map((sent, idx) => {
    const targetKw = keywords.find((k) => sent.toLowerCase().includes(k)) || keywords[idx % Math.max(1, keywords.length)] || "concept";
    const masked = sent.replace(new RegExp(`\\b${targetKw}\\b`, "i"), "_______");
    const distractors = allTerms.filter((t) => t.toLowerCase() !== targetKw.toLowerCase()).slice(0, 3);
    while (distractors.length < 3) {
      distractors.push(["Catalyst", "Inertia", "Checksum", "Gradient"][distractors.length]);
    }
    const correctTerm = titleCase(targetKw);
    const options = [correctTerm, ...distractors];
    // Deterministic shuffle per index so correct answer isn't always A
    const shift = idx % options.length;
    const rotated = [...options.slice(shift), ...options.slice(0, shift)];
    return {
      question: masked !== sent
        ? `Complete the statement from "${title}": ${masked}`
        : `Which term best matches this idea from "${title}": "${sent.slice(0, 110)}"?`,
      options: rotated,
      correctIndex: rotated.indexOf(correctTerm),
      explanation: `Source evidence: "${sent}"`,
    };
  });

  return {
    provider: "curiovault-local-ai",
    summary: sentences.slice(0, 3).join(" ") || content.slice(0, 320),
    whyItMatters: `Understanding ${title} builds your core Grade 9–12 reasoning skills and connects classroom theory to real-world technology, nature, and problem-solving.`,
    keyTerms,
    flashcards,
    quiz,
    curiosityPrompts: [
      `What is the main purpose of ${title}?`,
      keywords[0] ? `How does ${keywords[0]} connect to ${keywords[1] || "the rest of the process"}?` : `Give me the most important takeaway.`,
      `What would happen if one key step in ${title} stopped working?`,
      `Explain the last concept like I am teaching a classmate.`,
    ],
    generatedAt: new Date().toISOString(),
  };
}

export async function answerFromSource(title, content, question) {
  const q = String(question || "").trim();
  if (!q) return { answer: "Ask any question about this document to get a cited answer.", citations: [], provider: "curiovault-local-ai" };

  const ollamaPrompt = `You are a helpful high school tutor like NotebookLM. Answer ONLY using facts in the Source Text below. Quote exact words when helpful. If the answer is not in the source, say so clearly.
Reply ONLY as JSON: {"answer":"","citations":["short exact quote"]}
Source Title: ${title}
Source Text: ${String(content).slice(0, 6000)}
Student Question: ${q}`;

  const ai = await tryOllamaJson(ollamaPrompt);
  if (ai?.answer) {
    return {
      provider: `ollama:${config.ollamaModel}`,
      answer: String(ai.answer),
      citations: Array.isArray(ai.citations) ? ai.citations.slice(0, 3).map(String) : [],
    };
  }

  // Deterministic grounded retrieval with sentence scoring & exact citations
  const sentences = splitSentences(content);
  const qTerms = extractKeywords(q, 10);
  const scored = sentences.map((s) => {
    const low = s.toLowerCase();
    let score = 0;
    for (const term of qTerms) {
      if (low.includes(term)) score += 2;
      else if (term.length > 4 && low.includes(term.slice(0, 4))) score += 1;
    }
    return { s, score };
  });

  const best = scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.s);

  if (best.length === 0) {
    const fallback = sentences.slice(0, 2);
    return {
      provider: "curiovault-local-ai",
      answer: `I didn't find an exact match for that question inside "${title}". Remember, NotebookLM stays strictly grounded in your source so you never get made-up facts! Here is what this document focuses on: ${fallback.join(" ")}`,
      citations: fallback,
    };
  }

  return {
    provider: "curiovault-local-ai",
    answer: `Based directly on "${title}": ${best.join(" ")}`,
    citations: best,
  };
}
