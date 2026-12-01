// Gera a narração de cada cena no ElevenLabs, com o alinhamento por caractere para as legendas.
// Uso: node --env-file=.env scripts/narracao.mjs [id-da-cena ...]
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const chave = process.env.ELEVEN_LABS_API;
if (!chave) throw new Error('Defina ELEVEN_LABS_API em apps/video/.env');
const roteiro = JSON.parse(await readFile(new URL('../src/roteiro.json', import.meta.url)));
const saida = new URL('../public/gen/', import.meta.url);
await mkdir(saida, { recursive: true });
const filtro = process.argv.slice(2);

for (const cena of roteiro.cenas) {
  if (filtro.length && !filtro.includes(cena.id)) continue;
  const resposta = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${roteiro.voz}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: 'POST',
      headers: { 'xi-api-key': chave, 'content-type': 'application/json' },
      body: JSON.stringify({
        text: cena.texto,
        model_id: roteiro.modelo,
        voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.15, use_speaker_boost: true },
      }),
    },
  );
  if (!resposta.ok) throw new Error(`${cena.id}: ${resposta.status} ${await resposta.text()}`);
  const { audio_base64, alignment } = await resposta.json();
  await writeFile(new URL(`${cena.id}.mp3`, saida), Buffer.from(audio_base64, 'base64'));
  await writeFile(new URL(`${cena.id}.json`, saida), JSON.stringify(alignment));
  const fim = alignment.character_end_times_seconds.at(-1);
  console.log(`${cena.id}: ${fim.toFixed(2)} s`);
}
