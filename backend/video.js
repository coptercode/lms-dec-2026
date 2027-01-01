import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpeg from "ffmpeg-static";
import sharp from "sharp";
import { textToSpeech } from "./tts.js";
import { escapeXml } from "./security.js";
import { generateVideoScenes } from "./notebook.js";
import { detectDiagramCategory } from "./tutor.js";

const run = promisify(execFile);

// Clean geometric vector icons drawn inside a 100x100 viewBox (preserved for NotebookStudio)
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

// Subject- & topic-specific animated SVG educational diagrams (step = 1..4 reveals layers progressively!)
function drawTopicDiagramSvg(category, labels, equation, step, accent) {
  const l0 = escapeXml((labels[0] || "Concept").slice(0, 22));
  const l1 = escapeXml((labels[1] || "Mechanism").slice(0, 22));
  const l2 = escapeXml((labels[2] || "Outcome").slice(0, 22));
  const eq = equation ? escapeXml(equation.slice(0, 44)) : "";

  if (category === "mathematics") {
    return `<g transform="translate(80,175)">
      <rect x="0" y="0" width="540" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <!-- Coordinate grid -->
      <path d="M55 245 H495 M270 30 V265" stroke="#334155" stroke-width="3"/>
      <path d="M100 30 V265 M185 30 V265 M355 30 V265 M440 30 V265 M55 85 H495 M55 165 H495" stroke="#e2e8f0" stroke-width="1.5"/>
      <text x="498" y="250" font-size="16" font-weight="700" fill="#475569">x</text>
      <text x="278" y="42" font-size="16" font-weight="700" fill="#475569">y</text>
      ${step >= 2 ? `<path d="M110 45 Q270 345 430 45" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>` : ""}
      ${step >= 3 ? `<circle cx="172" cy="245" r="9" fill="#ea580c"/><circle cx="368" cy="245" r="9" fill="#ea580c"/>
        <text x="155" y="274" font-size="15" font-weight="700" fill="#c2410c">r₁</text>
        <text x="358" y="274" font-size="15" font-weight="700" fill="#c2410c">r₂</text>` : ""}
      ${step >= 4 ? `<circle cx="270" cy="195" r="8" fill="#1d4ed8"/><text x="284" y="198" font-size="15" font-weight="700" fill="#1d4ed8">Vertex</text>` : ""}
      <text x="270" y="28" font-size="16" font-weight="700" text-anchor="middle" fill="#0f172a">${eq || "y = ax² + bx + c  |  D = b² − 4ac"}</text>
    </g>
    <g transform="translate(650,175)">
      <rect x="0" y="0" width="550" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <rect x="28" y="28" width="494" height="58" rx="14" fill="#eff6ff"/>
      <text x="48" y="65" font-size="22" font-weight="700" fill="#1e3a8a">${l0}</text>
      ${step >= 2 ? `<rect x="28" y="110" width="494" height="58" rx="14" fill="#e6f7f5"/><text x="48" y="147" font-size="22" font-weight="700" fill="#0f766e">${l1}</text>` : ""}
      ${step >= 3 ? `<rect x="28" y="192" width="494" height="58" rx="14" fill="#fef3c7"/><text x="48" y="229" font-size="22" font-weight="700" fill="#92400e">${l2}</text>` : ""}
    </g>`;
  }

  if (category === "physics") {
    return `<g transform="translate(80,175)">
      <rect x="0" y="0" width="540" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <!-- Force / Prism / Optics animated diagram -->
      <polygon points="240,60 140,235 340,235" fill="#e0f2fe" stroke="#0284c7" stroke-width="4"/>
      ${step >= 2 ? `<line x1="25" y1="175" x2="188" y2="152" stroke="#f59e0b" stroke-width="7" stroke-linecap="round"/><text x="35" y="150" font-size="16" font-weight="700" fill="#b45309">Incident Ray</text>` : ""}
      ${step >= 3 ? `<line x1="188" y1="152" x2="294" y2="156" stroke="#0f172a" stroke-width="4" stroke-dasharray="8 6"/>
        <line x1="294" y1="156" x2="505" y2="120" stroke="#dc2626" stroke-width="5"/>
        <line x1="294" y1="156" x2="505" y2="165" stroke="#16a34a" stroke-width="5"/>
        <line x1="294" y1="156" x2="505" y2="215" stroke="#7c3aed" stroke-width="5"/>` : ""}
      ${step >= 4 ? `<path d="M80 268 H460" stroke="#334155" stroke-width="3" marker-end="url(#arr)"/>
        <text x="270" y="284" font-size="16" font-weight="700" text-anchor="middle" fill="#0f172a">${eq || "n₁ sin θ₁ = n₂ sin θ₂   |   F = m · a"}</text>` : ""}
    </g>
    <g transform="translate(650,175)">
      <rect x="0" y="0" width="550" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <text x="32" y="48" font-size="20" font-weight="700" fill="${accent}">Physics Concept Breakdown</text>
      <circle cx="52" cy="108" r="16" fill="#0284c7"/><text x="52" y="114" font-size="15" font-weight="700" text-anchor="middle" fill="#fff">1</text>
      <text x="84" y="115" font-size="22" font-weight="600" fill="#0f172a">${l0}</text>
      ${step >= 2 ? `<circle cx="52" cy="172" r="16" fill="#0d9488"/><text x="52" y="178" font-size="15" font-weight="700" text-anchor="middle" fill="#fff">2</text>
      <text x="84" y="179" font-size="22" font-weight="600" fill="#0f172a">${l1}</text>` : ""}
      ${step >= 3 ? `<circle cx="52" cy="236" r="16" fill="#d97706"/><text x="52" y="242" font-size="15" font-weight="700" text-anchor="middle" fill="#fff">3</text>
      <text x="84" y="243" font-size="22" font-weight="600" fill="#0f172a">${l2}</text>` : ""}
    </g>`;
  }

  if (category === "chemistry") {
    return `<g transform="translate(80,175)">
      <rect x="0" y="0" width="540" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <circle cx="270" cy="148" r="24" fill="#0f766e"/><text x="270" y="154" font-size="14" font-weight="700" text-anchor="middle" fill="#fff">p⁺ n⁰</text>
      <circle cx="270" cy="148" r="56" fill="none" stroke="#0284c7" stroke-width="3" stroke-dasharray="10 6"/>
      ${step >= 2 ? `<circle cx="326" cy="148" r="9" fill="#f59e0b"/><circle cx="214" cy="148" r="9" fill="#f59e0b"/>
        <circle cx="270" cy="148" r="96" fill="none" stroke="#0d9488" stroke-width="3"/>` : ""}
      ${step >= 3 ? `<circle cx="270" cy="52" r="9" fill="#ea580c"/><circle cx="366" cy="148" r="9" fill="#ea580c"/><circle cx="270" cy="244" r="9" fill="#ea580c"/><circle cx="174" cy="148" r="9" fill="#ea580c"/>` : ""}
      ${step >= 4 ? `<text x="270" y="280" font-size="16" font-weight="700" text-anchor="middle" fill="#0f766e">${eq || "K(2) · L(8) · M(18)  —  Max Electrons = 2n²"}</text>` : ""}
    </g>
    <g transform="translate(650,175)">
      <rect x="0" y="0" width="550" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <rect x="28" y="34" width="494" height="60" rx="14" fill="#e6f7f5"/><text x="48" y="72" font-size="22" font-weight="700" fill="#0f766e">Shell / Bond: ${l0}</text>
      ${step >= 2 ? `<rect x="28" y="118" width="494" height="60" rx="14" fill="#fef3c7"/><text x="48" y="156" font-size="22" font-weight="700" fill="#92400e">Reaction: ${l1}</text>` : ""}
      ${step >= 3 ? `<rect x="28" y="202" width="494" height="60" rx="14" fill="#e0f2fe"/><text x="48" y="240" font-size="22" font-weight="700" fill="#075985">Property: ${l2}</text>` : ""}
    </g>`;
  }

  if (category === "biology") {
    return `<g transform="translate(80,175)">
      <rect x="0" y="0" width="540" height="295" rx="20" fill="#f0fdf4" stroke="#86efac" stroke-width="2"/>
      <!-- Chloroplast / Cell organelle diagram -->
      <ellipse cx="270" cy="142" rx="190" ry="102" fill="#dcfce7" stroke="#15803d" stroke-width="5"/>
      <ellipse cx="270" cy="142" rx="168" ry="82" fill="#bbf7d0" stroke="#16a34a" stroke-width="3" stroke-dasharray="8 5"/>
      ${step >= 2 ? `<rect x="160" y="106" width="56" height="16" rx="8" fill="#15803d"/><rect x="160" y="128" width="56" height="16" rx="8" fill="#15803d"/><rect x="160" y="150" width="56" height="16" rx="8" fill="#15803d"/>
        <text x="188" y="192" font-size="14" font-weight="700" text-anchor="middle" fill="#14532d">Thylakoids</text>` : ""}
      ${step >= 3 ? `<path d="M230 135 H315 m-12 -10 l12 10 -12 10" stroke="#ea580c" stroke-width="5" fill="none"/>
        <circle cx="362" cy="138" r="38" fill="#fef3c7" stroke="#d97706" stroke-width="4"/><text x="362" y="143" font-size="13" font-weight="700" text-anchor="middle" fill="#92400e">Calvin Cycle</text>` : ""}
      ${step >= 4 ? `<text x="270" y="276" font-size="16" font-weight="700" text-anchor="middle" fill="#14532d">${eq || "6CO₂ + 6H₂O + Light → C₆H₁₂O₆ + 6O₂"}</text>` : ""}
    </g>
    <g transform="translate(650,175)">
      <rect x="0" y="0" width="550" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <text x="34" y="48" font-size="20" font-weight="700" fill="#15803d">Living System Flow</text>
      <rect x="34" y="76" width="482" height="52" rx="12" fill="#dcfce7"/><text x="54" y="110" font-size="21" font-weight="700" fill="#14532d">${l0}</text>
      ${step >= 2 ? `<rect x="34" y="144" width="482" height="52" rx="12" fill="#e0f2fe"/><text x="54" y="178" font-size="21" font-weight="700" fill="#075985">${l1}</text>` : ""}
      ${step >= 3 ? `<rect x="34" y="212" width="482" height="52" rx="12" fill="#fef3c7"/><text x="54" y="246" font-size="21" font-weight="700" fill="#92400e">${l2}</text>` : ""}
    </g>`;
  }

  if (category === "computer_science") {
    return `<g transform="translate(80,175)">
      <rect x="0" y="0" width="540" height="295" rx="20" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="270" y="38" font-size="17" font-weight="700" text-anchor="middle" fill="#5eead4">Algorithm Execution Flow</text>
      <rect x="170" y="60" width="200" height="44" rx="22" fill="#0d9488"/><text x="270" y="88" font-size="17" font-weight="700" text-anchor="middle" fill="#fff">START / INPUT</text>
      ${step >= 2 ? `<line x1="270" y1="104" x2="270" y2="128" stroke="#94a3b8" stroke-width="4"/>
        <polygon points="270,128 380,168 270,208 160,168" fill="#1d4ed8" stroke="#93c5fd" stroke-width="3"/>
        <text x="270" y="174" font-size="16" font-weight="700" text-anchor="middle" fill="#fff">Check Mid?</text>` : ""}
      ${step >= 3 ? `<line x1="160" y1="168" x2="70" y2="168" stroke="#f59e0b" stroke-width="4"/>
        <rect x="28" y="220" width="170" height="46" rx="10" fill="#334155"/><text x="113" y="249" font-size="15" font-weight="700" text-anchor="middle" fill="#fde68a">Left Half</text>
        <line x1="380" y1="168" x2="465" y2="168" stroke="#5eead4" stroke-width="4"/>
        <rect x="342" y="220" width="170" height="46" rx="10" fill="#334155"/><text x="427" y="249" font-size="15" font-weight="700" text-anchor="middle" fill="#5eead4">Right Half</text>` : ""}
      ${step >= 4 ? `<text x="270" y="284" font-size="14" font-weight="700" text-anchor="middle" fill="#cbd5e1">${eq || "Time Complexity: O(log n)"}</text>` : ""}
    </g>
    <g transform="translate(650,175)">
      <rect x="0" y="0" width="550" height="295" rx="20" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <rect x="28" y="34" width="494" height="60" rx="14" fill="#f1f5f9"/><text x="48" y="72" font-size="22" font-weight="700" fill="#0f172a">01. ${l0}</text>
      ${step >= 2 ? `<rect x="28" y="118" width="494" height="60" rx="14" fill="#e6f7f5"/><text x="48" y="156" font-size="22" font-weight="700" fill="#0f766e">02. ${l1}</text>` : ""}
      ${step >= 3 ? `<rect x="28" y="202" width="494" height="60" rx="14" fill="#dbeafe"/><text x="48" y="240" font-size="22" font-weight="700" fill="#1e40af">03. ${l2}</text>` : ""}
    </g>`;
  }

  // Humanities / Timeline / General visual cards
  return `<g transform="translate(80,185)">
    <line x1="90" y1="130" x2="1030" y2="130" stroke="#cbd5e1" stroke-width="8" stroke-linecap="round"/>
    ${[l0, l1, l2].slice(0, Math.min(3, step)).map((lbl, idx) => {
      const cx = 190 + idx * 365;
      return `<g>
        <rect x="${cx - 145}" y="20" width="290" height="225" rx="22" fill="#ffffff" stroke="${idx === step - 1 ? accent : "#cbd5e1"}" stroke-width="${idx === step - 1 ? 5 : 2}"/>
        <circle cx="${cx}" cy="92" r="40" fill="${accent}" opacity="0.16"/>
        <text x="${cx}" y="101" font-size="28" font-weight="800" text-anchor="middle" fill="${accent}">0${idx + 1}</text>
        <text x="${cx}" y="182" font-size="23" font-weight="700" text-anchor="middle" fill="#0f172a">${lbl}</text>
      </g>`;
    }).join("")}
  </g>`;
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

function drawOfficialSceneSvg({ scene, sceneIndex, totalScenes, step, badgeText, category }) {
  const pal = PALETTES[sceneIndex % PALETTES.length];
  const progressPct = Math.round(((sceneIndex + step / 4) / totalScenes) * 100);
  const barW = Math.round((1160 * Math.min(100, progressPct)) / 100);
  const labels = Array.isArray(scene.labels) && scene.labels.length ? scene.labels : ["Concept", "Process", "Outcome"];
  const captionLines = wrapText(scene.caption || scene.narration, 72).slice(0, 3);
  const captionSvg = captionLines
    .map(
      (line, idx) =>
        `<text x="640" y="${548 + idx * 36}" font-size="25" font-weight="500" text-anchor="middle" fill="#1e293b">${escapeXml(line)}</text>`
    )
    .join("");

  return `<svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg" font-family="DejaVu Sans, Arial, sans-serif">
    <rect width="1280" height="720" fill="${pal.bg}"/>
    <rect width="1280" height="134" fill="${pal.header}"/>
    <rect x="0" y="130" width="1280" height="6" fill="${pal.accent}"/>
    <rect x="60" y="28" width="320" height="32" rx="16" fill="${pal.accent}"/>
    <text x="220" y="50" font-size="14" font-weight="700" text-anchor="middle" fill="#ffffff">${escapeXml(badgeText.slice(0, 36))}</text>
    <text x="1220" y="50" font-size="17" font-weight="600" text-anchor="end" fill="#cbd5e1">Scene ${sceneIndex + 1}/${totalScenes} • ${escapeXml(category.toUpperCase())}</text>
    <text x="60" y="106" font-size="36" font-weight="700" fill="#ffffff">${escapeXml(String(scene.title || "").slice(0, 50))}</text>

    ${drawTopicDiagramSvg(category, labels, scene.equation || "", step, pal.accent)}

    <rect x="80" y="496" width="1120" height="148" rx="18" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
    ${captionSvg}

    <rect x="60" y="672" width="1160" height="10" rx="5" fill="#e2e8f0"/>
    <rect x="60" y="672" width="${barW}" height="10" rx="5" fill="${pal.accent}"/>
    <text x="640" y="704" font-size="14" text-anchor="middle" fill="#64748b">CurioVault Official Concept Video • Captions &amp; Transcript Synchronized</text>
  </svg>`;
}

function toVttTimestamp(sec) {
  const s = Math.max(0, sec);
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  const ms = String(Math.round((s % 1) * 1000)).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

async function probeMediaDuration(filePath) {
  try {
    const { stderr } = await run(ffmpeg, ["-i", filePath], { timeout: 15000 }).catch((e) => ({ stderr: e.stderr || "" }));
    const m = String(stderr || "").match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  } catch {
    return 0;
  }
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

/**
 * Full official animated educational concept video pipeline:
 *  - Subject- & topic-specific animated SVG diagrams
 *  - Progressive multi-frame reveal + FFmpeg fade transitions
 *  - Synchronized narration (or honest silent mode)
 *  - WebVTT captions + full transcript
 *  - Quality verification (file exists, non-zero size, duration probed)
 */
export async function renderOfficialEducationalVideo({
  scenes,
  outputDir,
  badgeText = "CURIOVAULT CONCEPT VIDEO",
  subjectHint = "",
  voiceProfile = "maya",
  language = "en",
  silentMode = false,
}) {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    throw new Error("Cannot render video without at least one storyboard scene.");
  }
  await fs.mkdir(outputDir, { recursive: true });
  const segmentFiles = [];
  const vttLines = ["WEBVTT", ""];
  const transcriptLines = [];
  let cursorSec = 0;
  let ttsProviderUsed = silentMode ? "silent" : "auto";

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const category = scene.diagramType && scene.diagramType !== "auto"
      ? scene.diagramType
      : detectDiagramCategory(`${subjectHint} ${scene.title} ${scene.caption} ${scene.narration}`);

    const narrationText = String(scene.narration || scene.caption || scene.title).trim();
    const mp3Path = path.join(outputDir, `off-scene-${i}.mp3`);
    const ttsRes = await textToSpeech(narrationText, mp3Path, {
      voice: voiceProfile,
      language,
      silent: silentMode,
    });
    ttsProviderUsed = ttsRes.provider;

    const audioDur = (await probeMediaDuration(mp3Path)) || 6;
    const stepDur = Math.max(1.2, audioDur / 4);

    const frameEntries = [];
    for (let step = 1; step <= 4; step++) {
      const pngName = `off-scene-${i}-step-${step}.png`;
      const pngPath = path.join(outputDir, pngName);
      const svg = drawOfficialSceneSvg({
        scene,
        sceneIndex: i,
        totalScenes: scenes.length,
        step,
        badgeText,
        category,
      });
      await sharp(Buffer.from(svg)).png().toFile(pngPath);
      frameEntries.push(`file '${pngName}'\nduration ${step < 4 ? stepDur.toFixed(2) : "600"}`);
    }
    frameEntries.push(`file 'off-scene-${i}-step-4.png'`);

    const framesListPath = path.join(outputDir, `off-scene-${i}-frames.txt`);
    await fs.writeFile(framesListPath, frameEntries.join("\n"), "utf8");

    const segMp4 = path.join(outputDir, `off-scene-${i}.mp4`);
    const fadeOutStart = Math.max(0.4, audioDur - 0.35).toFixed(2);
    await run(ffmpeg, [
      "-y",
      "-f", "concat", "-safe", "0", "-i", framesListPath,
      "-i", mp3Path,
      "-vf", `fps=15,fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.35,format=yuv420p`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "24",
      "-c:a", "aac", "-b:a", "96k", "-ar", "24000", "-ac", "1",
      "-shortest",
      segMp4,
    ]);
    segmentFiles.push(`file 'off-scene-${i}.mp4'`);

    const startTs = toVttTimestamp(cursorSec);
    const endTs = toVttTimestamp(cursorSec + audioDur);
    vttLines.push(`${i + 1}`);
    vttLines.push(`${startTs} --> ${endTs}`);
    vttLines.push(narrationText);
    vttLines.push("");
    transcriptLines.push(`[${startTs.slice(0, 8)}] Scene ${i + 1}: ${scene.title}\n${narrationText}`);
    cursorSec += audioDur;
  }

  const listPath = path.join(outputDir, "official-list.txt");
  await fs.writeFile(listPath, segmentFiles.join("\n"), "utf8");
  const finalMp4 = path.join(outputDir, "video.mp4");
  await run(ffmpeg, [
    "-y", "-f", "concat", "-safe", "0", "-i", listPath,
    "-c", "copy", "-movflags", "+faststart",
    finalMp4,
  ]);

  // Quality validation
  const stat = await fs.stat(finalMp4);
  if (!stat.size || stat.size < 1024) {
    throw new Error("Video quality validation failed: output MP4 is empty or corrupt.");
  }
  const totalDurationSec = (await probeMediaDuration(finalMp4)) || cursorSec;
  const captionsVtt = vttLines.join("\n");
  const transcript = transcriptLines.join("\n\n");
  await fs.writeFile(path.join(outputDir, "captions.vtt"), captionsVtt, "utf8");

  return {
    videoPath: finalMp4,
    captionsVtt,
    transcript,
    durationActualSec: Number(totalDurationSec.toFixed(2)),
    fileSize: stat.size,
    ttsProvider: ttsProviderUsed,
  };
}
