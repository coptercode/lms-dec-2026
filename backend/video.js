import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpeg from "ffmpeg-static";
import sharp from "sharp";
import { textToSpeech } from "./tts.js";
import { escapeXml } from "./security.js";
import { generateVideoScenes } from "./notebook.js";

const run = promisify(execFile);

// Clean geometric vector icons drawn inside a 100x100 viewBox
const ICONS = {
  sun: `<circle cx="50" cy="50" r="20" fill="#f59e0b"/><path d="M50 8v14M50 78v14M8 50h14M78 50h14M20 20l10 10M70 70l10 10M80 20L70 30M30 70L20 80" stroke="#f59e0b" stroke-width="6.5" stroke-linecap="round"/>`,
  water: `<path d="M50 10C68 38 78 52 78 65a28 24 0 0 1-56 0c0-13 10-27 28-55z" fill="#0284c7"/><path d="M38 62c0 6 4 11 10 12" stroke="#bae6fd" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  leaf: `<path d="M16 82C12 36 42 12 86 14 88 60 58 88 16 82z" fill="#16a34a"/><path d="M16 84L68 34" stroke="#dcfce7" stroke-width="4.5" stroke-linecap="round"/>`,
  plant: `<path d="M50 70V32" stroke="#15803d" stroke-width="6.5" stroke-linecap="round"/><path d="M50 48C30 50 18 38 18 22c20-2 32 8 32 26zM50 40c0-18 12-28 32-26 0 16-12 28-32 26z" fill="#16a34a"/><path d="M30 70h40l-6 22H36z" fill="#d97706"/>`,
  gas: `<circle cx="34" cy="56" r="20" fill="#64748b"/><circle cx="62" cy="44" r="24" fill="#94a3b8"/><circle cx="68" cy="64" r="17" fill="#475569"/>`,
  oxygen: `<circle cx="36" cy="60" r="22" fill="#38bdf8"/><circle cx="68" cy="36" r="16" fill="#0ea5e9"/><circle cx="74" cy="72" r="10" fill="#7dd3fc"/>`,
  food: `<path d="M50 10l34 19v40L50 90 16 69V29z" fill="#ea580c"/><path d="M50 10v40l34 19M50 50L16 69" stroke="#ffedd5" stroke-width="4" fill="none"/>`,
  idea: `<circle cx="50" cy="40" r="26" fill="#f59e0b"/><path d="M38 66h24v16H38z" fill="#475569"/><path d="M42 86h16" stroke="#334155" stroke-width="5" stroke-linecap="round"/>`,
  book: `<path d="M10 22c18-8 30-4 40 6 10-10 22-14 40-6v58c-18-7-30-4-40 6-10-10-22-13-40-6z" fill="#0d9488"/><path d="M50 28v58" stroke="#ccfbf1" stroke-width="4"/>`,
  atom: `<circle cx="50" cy="50" r="9" fill="#0f766e"/><ellipse cx="50" cy="50" rx="38" ry="15" fill="none" stroke="#0284c7" stroke-width="4" transform="rotate(30 50 50)"/><ellipse cx="50" cy="50" rx="38" ry="15" fill="none" stroke="#f59e0b" stroke-width="4" transform="rotate(-30 50 50)"/>`,
  wave: `<path d="M8 50 Q22 18 36 50 T64 50 T92 50" fill="none" stroke="#0284c7" stroke-width="6" stroke-linecap="round"/><path d="M8 62 Q22 38 36 62 T64 62 T92 62" fill="none" stroke="#0d9488" stroke-width="4" stroke-linecap="round" opacity="0.65"/>`,
  shield: `<path d="M50 8L84 22v26c0 22-14 36-34 44C30 84 16 70 16 48V22z" fill="#0d9488"/><path d="M36 50l10 10 20-22" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
  lock: `<rect x="22" y="44" width="56" height="42" rx="8" fill="#0f172a"/><path d="M34 44V32a16 16 0 0 1 32 0v12" fill="none" stroke="#0d9488" stroke-width="7"/><circle cx="50" cy="64" r="6" fill="#f59e0b"/>`,
  globe: `<circle cx="50" cy="50" r="36" fill="none" stroke="#0284c7" stroke-width="5"/><ellipse cx="50" cy="50" rx="18" ry="36" fill="none" stroke="#0d9488" stroke-width="4"/><path d="M14 50h72M20 32h60M20 68h60" stroke="#0284c7" stroke-width="3"/>`,
  rocket: `<path d="M50 10c16 16 20 34 18 54H32c-2-20 2-38 18-54z" fill="#1d4ed8"/><circle cx="50" cy="42" r="8" fill="#bae6fd"/><path d="M32 54l-12 16h12M68 54l12 16H68M42 64l8 22 8-22" fill="#f59e0b"/>`,
  chart: `<path d="M16 82h68" stroke="#334155" stroke-width="5" stroke-linecap="round"/><rect x="24" y="48" width="14" height="32" rx="3" fill="#0d9488"/><rect x="44" y="28" width="14" height="52" rx="3" fill="#1d4ed8"/><rect x="64" y="38" width="14" height="42" rx="3" fill="#f59e0b"/>`,
};

const PALETTES = [
  { header: "#0f172a", accent: "#0d9488", bg: "#f4f7fa", chip: "#e6f6f4", chipText: "#0f766e" },
  { header: "#102a43", accent: "#1d4ed8", bg: "#f3f6fb", chip: "#e0ecff", chipText: "#1e40af" },
  { header: "#1e293b", accent: "#d97706", bg: "#faf7f2", chip: "#fef3c7", chipText: "#b45309" },
  { header: "#134e4a", accent: "#0284c7", bg: "#f2faf9", chip: "#e0f2fe", chipText: "#0369a1" },
];

export const makeSlides = (title, content) => generateVideoScenes(title, content);

function wrapText(text, maxChars) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (current && next.length > maxChars) {
      lines.push(current);
      current = w;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawSlideSvg(scene, objects, visibleCount, sceneIndex, totalScenes) {
  const pal = PALETTES[sceneIndex % PALETTES.length];
  const progressPct = Math.round(((sceneIndex + visibleCount / Math.max(1, objects.length)) / totalScenes) * 100);
  const barW = Math.round((1160 * Math.min(100, progressPct)) / 100);
  const gap = 1080 / objects.length;
  const startX = 100;

  const cards = objects
    .slice(0, visibleCount)
    .map((o, i) => {
      const cx = startX + gap * i + gap / 2;
      const isCurrent = i === visibleCount - 1;
      const arrow =
        i > 0
          ? `<path d="M${cx - gap + 124} 325 H${cx - 124} m-18 -14 l18 14 -18 14" stroke="${pal.accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
          : "";
      return `${arrow}
        <g>
          <rect x="${cx - 114}" y="220" width="228" height="222" rx="22" fill="#ffffff" stroke="${isCurrent ? pal.accent : "#cbd5e1"}" stroke-width="${isCurrent ? 4.5 : 2}"/>
          <circle cx="${cx}" cy="306" r="56" fill="${pal.chip}"/>
          <g transform="translate(${cx - 42} 264) scale(0.84)">${ICONS[o.icon] || ICONS.idea}</g>
          <text x="${cx}" y="405" font-size="${String(o.label || "").length > 11 ? 19 : 23}" font-weight="700" text-anchor="middle" fill="#0f172a">${escapeXml(String(o.label || "").slice(0, 18))}</text>
        </g>`;
    })
    .join("");

  const captionLines = wrapText(scene.caption, 68).slice(0, 3);
  const captionSvg = captionLines
    .map(
      (line, idx) =>
        `<text x="640" y="${548 + idx * 38}" font-size="27" font-weight="500" text-anchor="middle" fill="#1e293b">${escapeXml(line)}</text>`
    )
    .join("");

  return `<svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg" font-family="DejaVu Sans, Arial, sans-serif">
    <rect width="1280" height="720" fill="${pal.bg}"/>
    <rect width="1280" height="128" fill="${pal.header}"/>
    <rect x="0" y="124" width="1280" height="6" fill="${pal.accent}"/>

    <rect x="60" y="34" width="236" height="34" rx="17" fill="${pal.accent}"/>
    <text x="178" y="57" font-size="16" font-weight="700" text-anchor="middle" fill="#ffffff">CURIOVAULT STUDIO</text>
    <text x="1220" y="56" font-size="18" font-weight="600" text-anchor="end" fill="#cbd5e1">Scene ${sceneIndex + 1} of ${totalScenes}</text>

    <text x="60" y="102" font-size="38" font-weight="700" fill="#ffffff">${escapeXml(String(scene.title || "").slice(0, 48))}</text>

    ${cards}

    <rect x="60" y="492" width="1160" height="156" rx="20" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
    ${captionSvg}

    <rect x="60" y="672" width="1160" height="10" rx="5" fill="#e2e8f0"/>
    <rect x="60" y="672" width="${barW}" height="10" rx="5" fill="${pal.accent}"/>
    <text x="640" y="704" font-size="14" text-anchor="middle" fill="#64748b">Grades 9-12 Interactive Video Overview • Source-Grounded Learning</text>
  </svg>`;
}

export async function makeVideo(scenesOrPromise, dir) {
  const result = await scenesOrPromise;
  const scenes = Array.isArray(result) ? result : result.scenes;
  const aiProvider = Array.isArray(result) ? "curiovault-local-ai" : result.provider;
  if (!Array.isArray(scenes) || scenes.length === 0) {
    throw new Error("No video scenes available to render");
  }

  await fs.mkdir(dir, { recursive: true });
  const segmentList = [];
  let ttsProviderUsed = "auto";

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const objects = scene.objects?.length ? scene.objects.slice(0, 4) : [{ icon: "idea", label: "Key Idea" }];
    const mp3 = path.join(dir, `scene-${i}.mp3`);
    const ttsRes = await textToSpeech(scene.narration || scene.caption, mp3, { voice: i % 2 === 0 ? "maya" : "arjun" });
    ttsProviderUsed = ttsRes.provider;

    const frames = [];
    for (let n = 1; n <= objects.length; n++) {
      const pngName = `scene-${i}-step-${n}.png`;
      const pngPath = path.join(dir, pngName);
      const svg = drawSlideSvg(scene, objects, n, i, scenes.length);
      await sharp(Buffer.from(svg)).png().toFile(pngPath);
      const duration = n < objects.length ? 1.8 : 600;
      frames.push(`file '${pngName}'\nduration ${duration}`);
    }
    frames.push(`file 'scene-${i}-step-${objects.length}.png'`);

    const framesTxt = path.join(dir, `scene-${i}-frames.txt`);
    await fs.writeFile(framesTxt, frames.join("\n"), "utf8");
    const segMp4 = path.join(dir, `scene-${i}.mp4`);
    await run(ffmpeg, [
      "-y",
      "-f", "concat", "-safe", "0", "-i", framesTxt,
      "-i", mp3,
      "-vf", "fps=12,format=yuv420p",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
      "-c:a", "aac", "-b:a", "96k", "-ar", "24000", "-ac", "1",
      "-shortest",
      segMp4,
    ]);
    segmentList.push(`file 'scene-${i}.mp4'`);
  }

  const listPath = path.join(dir, "list.txt");
  await fs.writeFile(listPath, segmentList.join("\n"), "utf8");
  const outMp4 = path.join(dir, "lesson.mp4");
  await run(ffmpeg, [
    "-y", "-f", "concat", "-safe", "0", "-i", listPath,
    "-c", "copy", "-movflags", "+faststart",
    outMp4,
  ]);

  return { videoPath: outMp4, scenes, aiProvider, ttsProvider: ttsProviderUsed };
}
