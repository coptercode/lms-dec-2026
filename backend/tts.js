// Upgraded multi-provider TTS engine with Two-Host Podcast mode support.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpeg from "ffmpeg-static";
import { config } from "./config.js";

const run = promisify(execFile);

let cachedEspeak = null;
async function findBinary(names) {
  for (const name of names) {
    try {
      await run("which", [name]);
      return name;
    } catch {
      // continue
    }
  }
  return null;
}

export async function detectTtsProvider() {
  const requested = config.ttsProvider || "auto";
  if (requested !== "auto") return requested;
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return "google";
  if (await findBinary(["edge-tts"])) return "edge";
  if (process.platform === "win32") return "windows";
  const espeak = await findBinary(["espeak-ng", "espeak"]);
  if (espeak) {
    cachedEspeak = espeak;
    return "espeak";
  }
  if (process.platform === "darwin" && (await findBinary(["say"]))) return "macos";
  return "ambient";
}

export function splitText(text, limit = 4000) {
  const parts = [];
  let current = "";
  for (const word of String(text || "").split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word;
    if (current && Buffer.byteLength(next) > limit) {
      parts.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts;
}

async function synthesizeEspeakWav(text, wavPath, voiceProfile = "maya") {
  const bin = cachedEspeak || (await findBinary(["espeak-ng", "espeak"]));
  if (!bin) throw new Error("espeak-ng not found");
  const isArjun = voiceProfile === "arjun";
  const voice = isArjun ? "en-us+m3" : "en-us+f3";
  const speed = isArjun ? "152" : "160";
  const pitch = isArjun ? "44" : "62";
  // Write text via stdin so no shell escaping or arg-length issues can occur.
  await new Promise((resolve, reject) => {
    const proc = execFile(
      bin,
      ["-v", voice, "-s", speed, "-p", pitch, "-g", "4", "-w", wavPath],
      { timeout: 60000 },
      (err) => (err ? reject(err) : resolve())
    );
    proc.stdin.write(String(text));
    proc.stdin.end();
  });
}

async function espeak(text, output, voiceProfile = "maya") {
  const tmpWav = `${output}.${process.pid}.${Date.now()}.wav`;
  try {
    await synthesizeEspeakWav(text, tmpWav, voiceProfile);
    await run(ffmpeg, [
      "-y", "-i", tmpWav,
      "-af", "highpass=f=80,lowpass=f=6800,acompressor=threshold=-18dB:ratio=2.5",
      "-codec:a", "libmp3lame", "-b:a", "96k", "-ar", "24000", "-ac", "1",
      output,
    ]);
  } finally {
    await fs.rm(tmpWav, { force: true });
  }
}

async function google(text, output, voiceProfile = "maya", language = "en") {
  const { default: tts } = await import("@google-cloud/text-to-speech");
  const client = new tts.TextToSpeechClient();
  const isTa = language === "ta";
  const voiceName = isTa
    ? (voiceProfile === "arjun" ? "ta-IN-Wavenet-B" : "ta-IN-Wavenet-A")
    : (voiceProfile === "arjun" ? "en-IN-Wavenet-B" : "en-IN-Wavenet-A");
  const audio = [];
  for (const part of splitText(text)) {
    const [res] = await client.synthesizeSpeech({
      input: { text: part },
      voice: { languageCode: isTa ? "ta-IN" : "en-IN", name: voiceName },
      audioConfig: { audioEncoding: "MP3" },
    });
    audio.push(res.audioContent);
  }
  await fs.writeFile(output, Buffer.concat(audio));
}

async function windows(text, output) {
  const txt = `${output}.txt`;
  const wav = `${output}.wav`;
  try {
    await fs.writeFile(txt, text, "utf8");
    const script =
      "Add-Type -AssemblyName System.Speech;" +
      "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;" +
      "$s.SetOutputToWaveFile($env:TTS_WAV);" +
      "$s.Speak((Get-Content -Raw -Encoding UTF8 $env:TTS_TXT));" +
      "$s.Dispose()";
    await run("powershell", ["-NoProfile", "-Command", script], {
      env: { ...process.env, TTS_WAV: wav, TTS_TXT: txt },
    });
    await run(ffmpeg, ["-y", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "96k", output]);
  } finally {
    await Promise.all([fs.rm(txt, { force: true }), fs.rm(wav, { force: true })]);
  }
}

export async function detectTtsCapabilities() {
  const provider = await detectTtsProvider();
  const hasGoogle = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  const hasEdge = Boolean(await findBinary(["edge-tts"]));
  const hasEspeak = Boolean(await findBinary(["espeak-ng", "espeak"]));
  const languages = [{ code: "en", label: "English", configured: provider !== "ambient", provider }];
  // Tamil voice support is only marked configured when a Tamil-capable provider is actually present.
  const tamilConfigured = hasGoogle || hasEdge;
  languages.push({
    code: "ta",
    label: "Tamil (தமிழ்)",
    configured: tamilConfigured,
    provider: hasGoogle ? "google (ta-IN)" : hasEdge ? "edge (ta-IN)" : "not_configured",
    note: tamilConfigured ? "Configured" : "Requires GOOGLE_APPLICATION_CREDENTIALS or edge-tts installed for Tamil neural voices.",
  });
  return { defaultProvider: provider, hasGoogle, hasEdge, hasEspeak, languages };
}

async function silentTrack(text, output) {
  const seconds = Math.max(3, Math.min(45, Math.round(String(text || "").split(/\s+/).filter(Boolean).length / 2.6)));
  await run(ffmpeg, [
    "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
    "-t", String(seconds), "-codec:a", "libmp3lame", "-b:a", "64k", output,
  ]);
}

async function edgeTts(text, output, voiceProfile = "maya", language = "en") {
  let voice = voiceProfile === "arjun" ? "en-IN-PrabhatNeural" : "en-IN-NeerjaNeural";
  if (language === "ta") {
    voice = voiceProfile === "arjun" ? "ta-IN-ValluvarNeural" : "ta-IN-PallaviNeural";
  }
  await run("edge-tts", ["--voice", voice, "--text", text, "--write-media", output], {
    timeout: 60000,
  });
}

async function macos(text, output) {
  const aiff = `${output}.aiff`;
  try {
    await run("say", ["-o", aiff, text]);
    await run(ffmpeg, ["-y", "-i", aiff, "-codec:a", "libmp3lame", "-b:a", "96k", output]);
  } finally {
    await fs.rm(aiff, { force: true });
  }
}

// Gentle warm chord fallback (much nicer than a raw 440Hz beep when no TTS binary is installed)
async function ambient(text, output) {
  const seconds = Math.max(3, Math.min(20, Math.round(text.split(/\s+/).length / 3)));
  await run(ffmpeg, [
    "-y",
    "-f", "lavfi",
    "-i", `aevalsrc=0.09*sin(2*PI*261.63*t)+0.06*sin(2*PI*329.63*t)+0.05*sin(2*PI*392.00*t):d=${seconds}`,
    "-af", `afade=t=in:ss=0:d=0.6,afade=t=out:st=${Math.max(0.5, seconds - 0.8)}:d=0.8`,
    "-codec:a", "libmp3lame", "-b:a", "96k",
    output,
  ]);
}

export async function textToSpeech(text, output, options = {}) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) throw new Error("No text to convert to audio");
  await fs.mkdir(path.dirname(output), { recursive: true });
  if (options.silent) {
    await silentTrack(clean, output);
    return { output, provider: "silent" };
  }
  const provider = await detectTtsProvider();
  const voiceProfile = options.voice || "maya";
  const language = options.language || "en";
  if (language === "ta" && provider !== "google" && provider !== "edge") {
    // Be strictly honest: do not synthesize garbled English-voice Tamil; emit silent track & label provider.
    await silentTrack(clean, output);
    return { output, provider: "silent (tamil-tts-not-configured)" };
  }
  const providers = {
    google: (t, o, v) => google(t, o, v, language),
    windows,
    espeak,
    edge: (t, o, v) => edgeTts(t, o, v, language),
    macos,
    ambient,
    silent: silentTrack,
    test: ambient,
  };
  const fn = providers[provider] || ambient;
  await fn(clean, output, voiceProfile);
  return { output, provider };
}

/**
 * Generates a real two-host NotebookLM-style podcast MP3 by synthesizing each
 * dialogue turn with a distinct voice and concatenating with natural pauses.
 */
export async function generatePodcastAudio(dialogueTurns, outputMp3) {
  if (!Array.isArray(dialogueTurns) || dialogueTurns.length === 0) {
    throw new Error("Podcast script is empty");
  }
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "curiovault-pod-"));
  const provider = await detectTtsProvider();
  const concatEntries = [];
  try {
    // Generate a 0.35s clean silence clip for natural pauses between hosts.
    const silenceFile = path.join(tmpDir, "pause.mp3");
    await run(ffmpeg, [
      "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
      "-t", "0.35", "-codec:a", "libmp3lame", "-b:a", "96k", silenceFile,
    ]);

    for (let i = 0; i < dialogueTurns.length; i++) {
      const turn = dialogueTurns[i];
      const speaker = String(turn.speaker || "Maya").toLowerCase().includes("arjun") ? "arjun" : "maya";
      const segMp3 = path.join(tmpDir, `turn-${i}.mp3`);
      await textToSpeech(turn.text, segMp3, { voice: speaker });
      concatEntries.push(`file '${segMp3.replace(/'/g, "'\\''")}'`);
      if (i < dialogueTurns.length - 1) {
        concatEntries.push(`file '${silenceFile.replace(/'/g, "'\\''")}'`);
      }
    }

    const listPath = path.join(tmpDir, "list.txt");
    await fs.writeFile(listPath, concatEntries.join("\n"), "utf8");
    await fs.mkdir(path.dirname(outputMp3), { recursive: true });
    await run(ffmpeg, [
      "-y", "-f", "concat", "-safe", "0", "-i", listPath,
      "-c:a", "libmp3lame", "-b:a", "96k", "-ar", "24000", "-ac", "1",
      outputMp3,
    ]);
    return { output: outputMp3, provider };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
