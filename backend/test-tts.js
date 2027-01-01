import "dotenv/config";
import { textToSpeech, detectTtsProvider } from "./tts.js";

const provider = await detectTtsProvider();
const res = await textToSpeech(
  "Welcome to CurioVault Studio! Photosynthesis turns sunlight, water, and carbon dioxide into glucose and fresh oxygen.",
  "sample.mp3",
  { voice: "maya" }
);
console.log(`Created ${res.output} using detected provider: ${res.provider} (configured: ${provider})`);
