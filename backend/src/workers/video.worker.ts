import "dotenv/config";

import { pool } from "../config/database.js";

import {
    writeFile,
    readFile,
    mkdir,
    rm,
    stat
} from "node:fs/promises";

import { randomUUID, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const execute = promisify(execFile);

const sleep = (ms: number) =>
    new Promise(resolve => setTimeout(resolve, ms));

interface VideoJob {
    video_job_id: string;
    video_title: string;
    narration_language: string;
    target_duration_seconds: number;
    extracted_text: string;
}

function generateScript(job: VideoJob) {

    if (job.narration_language !== "en") {
        throw new Error(
            "Tamil narration requires an installed Tamil voice"
        );
    }

    const source = job.extracted_text
        .replace(/\s+/g, " ")
        .trim();

    const words = source.split(/\s+/);

    const targetWords = Math.min(
        550,
        Math.max(
            40,
            Math.floor(job.target_duration_seconds * 2)
        )
    );

    const sentences =
        source.match(/[^.!?]+[.!?]?/g) ?? [source];

    const selected: string[] = [];

    let count = 0;

    for (const sentence of sentences) {

        const clean = sentence.trim();

        if (clean.length < 15) continue;

        const length = clean.split(/\s+/).length;

        if (count + length > targetWords) break;

        selected.push(clean);

        count += length;
    }

    const content = selected.length
        ? selected.join(" ")
        : words.slice(0, targetWords).join(" ");

    const script = (
        `Welcome to this lesson on ${job.video_title}. ` +
        content +
        " This concludes our lesson. Review the key concepts and practise what you have learned."
    ).slice(0, 3900);

    if (script.length < 50) {
        throw new Error("Insufficient source text");
    }

    return script;
}

function wrapText(text: string, width = 48) {

    const lines: string[] = [];

    let line = "";

    for (const word of text.split(/\s+/)) {

        if (line.length + word.length + 1 > width) {
            if (line) lines.push(line);
            line = word;
        } else {
            line += (line ? " " : "") + word;
        }
    }

    if (line) lines.push(line);

    return lines.join("\n");
}

function createSlides(script: string) {

    const words = script.split(/\s+/);

    const slides: string[] = [];

    for (let i = 0; i < words.length; i += 35) {
        slides.push(words.slice(i, i + 35).join(" "));
    }

    return slides;
}

async function processJob(job: VideoJob) {

    const workId = randomUUID();

    const temp = path.resolve(
        "private-media/temp",
        workId
    );

    const filename = workId + ".mp4";

    const output = path.resolve(
        "private-media/videos",
        filename
    );

    let registered = false;

    try {

        await mkdir(temp, { recursive: true });

        await mkdir(
            path.dirname(output),
            { recursive: true }
        );

        console.log("Processing job:", job.video_job_id);

        const script = generateScript(job);

        await pool.query(`
            SELECT ai_content.save_generated_script($1,$2)
        `, [
            job.video_job_id,
            script
        ]);

        const slides = createSlides(script);

        const ttsScript = `
param(
    [string]$InputFile,
    [string]$OutputFile
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Speech

$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer

try {
    $speaker.SelectVoice("Microsoft Zira Desktop")
    $speaker.Rate = 0
    $speaker.Volume = 100

    $text = [System.IO.File]::ReadAllText($InputFile)

    $speaker.SetOutputToWaveFile($OutputFile)
    $speaker.Speak($text)
}
finally {
    $speaker.Dispose()
}
`;

        await writeFile(
            path.join(temp, "narrate.ps1"),
            ttsScript,
            "utf8"
        );

        await writeFile(
            path.join(temp, "title.txt"),
            wrapText(job.video_title, 40),
            "utf8"
        );

        await writeFile(path.join(temp, "arial.ttf"), await readFile(path.join(process.env.WINDIR || "C:/Windows", "Fonts", "arial.ttf")));
        const segments: string[] = [];

        for (let i = 0; i < slides.length; i++) {

            const textName = `slide-${i}.txt`;

            const narrationName = `speech-${i}.txt`;

            const audioName = `audio-${i}.wav`;

            const videoName = `segment-${i}.mp4`;

            await writeFile(
                path.join(temp, textName),
                wrapText(slides[i]),
                "utf8"
            );

            await writeFile(
                path.join(temp, narrationName),
                slides[i],
                "utf8"
            );

            console.log(
                `Generating slide ${i + 1}/${slides.length}`
            );

            await execute("powershell.exe", [
                "-NoProfile",
                "-NonInteractive",
                "-File",
                path.join(temp, "narrate.ps1"),
                "-InputFile",
                path.join(temp, narrationName),
                "-OutputFile",
                path.join(temp, audioName)
            ], {
                timeout: 120000,
                windowsHide: true
            });

            const filters = [

                "drawbox=x=0:y=0:w=iw:h=150:color=0x1e40af:t=fill",

                "drawtext=fontfile=arial.ttf:textfile=title.txt:expansion=none:fontsize=34:fontcolor=white:x=(w-tw)/2:y=35",

                `drawtext=fontfile=arial.ttf:textfile=${textName}:expansion=none:fontsize=36:fontcolor=white:line_spacing=16:x=(w-tw)/2:y=(h-th)/2+35`,

                `drawtext=fontfile=arial.ttf:text='LEARNING SLIDE ${i + 1} OF ${slides.length}':fontsize=22:fontcolor=0x93c5fd:x=50:y=h-55`

            ].join(",");

            await execute("ffmpeg", [

                "-nostdin",
                "-hide_banner",
                "-loglevel", "error",
                "-y",

                "-f", "lavfi",
                "-i",
                "color=c=0x14213d:s=1280x720:r=25",

                "-i", audioName,

                "-vf", filters,

                "-c:v", "libx264",
                "-preset", "ultrafast",
                "-pix_fmt", "yuv420p",

                "-c:a", "aac",
                "-b:a", "128k",
                "-ar", "44100",
                "-ac", "1",

                "-shortest",
                videoName

            ], {
                cwd: temp,
                timeout: 300000,
                maxBuffer: 4 * 1024 * 1024,
                windowsHide: true
            });

            segments.push(`file '${videoName}'`);
        }

        await writeFile(
            path.join(temp, "segments.txt"),
            segments.join("\n"),
            "utf8"
        );

        await execute("ffmpeg", [

            "-nostdin",
            "-hide_banner",
            "-loglevel", "error",
            "-y",

            "-f", "concat",
            "-safe", "0",
            "-i", "segments.txt",

            "-c", "copy",
            "-movflags", "+faststart",

            output

        ], {
            cwd: temp,
            timeout: 300000,
            windowsHide: true
        });

        const metadata = await stat(output);

        const checksum = createHash("sha256")
            .update(await readFile(output))
            .digest("hex");

        await pool.query(`
            SELECT ai_content.finish_video_job(
                $1,$2,$3,$4
            )
        `, [
            job.video_job_id,
            filename,
            metadata.size,
            checksum
        ]);

        registered = true;

        console.log(
            "FREE VIDEO GENERATED - REVIEW REQUIRED:",
            job.video_job_id
        );

    } catch (error) {

        console.error(
            "Generation failed:",
            job.video_job_id,
            error instanceof Error
                ? error.message
                : "Unknown error"
        );

        await pool.query(`
            SELECT ai_content.fail_video_job($1)
        `, [job.video_job_id]);

    } finally {

        await rm(temp, {
            recursive: true,
            force: true
        });

        if (!registered) {
            await rm(output, { force: true });
        }
    }
}

async function main() {

    await execute("ffmpeg", ["-version"]);

    console.log("FREE OFFLINE VIDEO WORKER STARTED");
    console.log("Narration: Microsoft Zira");
    console.log("OpenAI API: NOT REQUIRED");

    while (true) {

        const result = await pool.query(`
            SELECT ai_content.claim_video_job() AS job
        `);

        const job: VideoJob | null =
            result.rows[0].job;

        if (!job) {
            await sleep(5000);
            continue;
        }

        await processJob(job);
    }
}

main().catch(async (error) => {

    console.error(
        "Video worker stopped:",
        error instanceof Error
            ? error.message
            : "Unknown error"
    );

    await pool.end();

    process.exitCode = 1;
});

