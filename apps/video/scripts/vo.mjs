// Voiceover per scene (ElevenLabs), with character alignment for captions.
// Usage: node --env-file=.env scripts/vo.mjs [scene-id ...]
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const key = process.env.ELEVEN_LABS_API;
if (!key) throw new Error('Set ELEVEN_LABS_API in apps/video/.env');
const script = JSON.parse(await readFile(new URL('../src/script.json', import.meta.url)));
const out = new URL('../public/vo/', import.meta.url);
await mkdir(out, { recursive: true });
const only = process.argv.slice(2);

for (const scene of script.scenes) {
  if (only.length && !only.includes(scene.id)) continue;
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${script.voice}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: scene.vo, model_id: script.model, voice_settings: script.voiceSettings }),
    },
  );
  if (!res.ok) throw new Error(`${scene.id}: ${res.status} ${await res.text()}`);
  const { audio_base64, alignment } = await res.json();
  await writeFile(new URL(`${scene.id}.mp3`, out), Buffer.from(audio_base64, 'base64'));
  await writeFile(new URL(`${scene.id}.json`, out), JSON.stringify(alignment));
  console.log(`${scene.id}: ${alignment.character_end_times_seconds.at(-1).toFixed(2)} s`);
}
