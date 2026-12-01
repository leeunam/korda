# Korda hero video

Remotion composition that recreates the landing hero as an 8s video (logo card, then the hero) (16:9 and 9:16).

```bash
npm install
npm run studio                                              # preview in the browser
npm run render                                              # out/hero.mp4 (1920×1080)
npx remotion render src/index.ts HeroVertical out/hero-9x16.mp4  # 1080×1920
```

`src/scene.ts` is a copy of the flock logic in `apps/web/src/components/landing/HandScene.tsx`; keep the two in sync.
`public/` holds copies of `landing-arm.webp` and `korda-wordmark-white.svg` from `apps/web/public/`.

## Vídeo da submissão (`Submissao`)

Narração em `src/roteiro.json` (texto, voz e trecho da gravação de cada cena). A gravação do painel e os áudios ficam em `public/gen/`.

```bash
# 1. Grave o painel /operador (executor roteirizado, sem LLM) e copie para public/gen/painel.webm
# 2. Narração e alinhamento das legendas (ELEVEN_LABS_API em apps/video/.env)
node --env-file=.env scripts/narracao.mjs            # todas as cenas
node --env-file=.env scripts/narracao.mjs plano      # só uma cena
# 3. Render
npx remotion render src/index.ts Submissao out/submissao.mp4
```

A duração de cada cena segue o áudio. Nas cenas de tela, `de`/`ate` marcam o trecho da gravação; o vídeo desacelera até 0,6× e congela o último quadro se a fala for mais longa.

## Launch video (`Launch`, English, 60 fps)

| File | What it holds |
| --- | --- |
| `src/theme.ts` | Black/white tokens, Source Serif 4 (display) and Silkscreen (pixel), sizes, safe area, product frame. |
| `src/motion.ts` | 60 fps, 120 BPM (`BEAT` = 30 frames), `ENTER`/`EXIT` curves, `STAGGER`, spring configs. |
| `src/timeline.ts` | Scene order, transitions, and lengths in whole beats derived from each voiceover. |
| `src/script.json` | Voiceover lines, ElevenLabs voice and settings. |
| `src/scenes/*.tsx` | One component per scene; on-screen copy comes from the `copy` prop (editable in Studio). |
| `src/components/` | `DataField` (chaos → table → pipeline), `ProductScene` (camera over real MVP captures), `Words`, pixel decorations, captions. |
| `public/vo/`, `public/music/track.mp3`, `public/sfx/` | Voiceover + alignment, music (ElevenLabs), whoosh/pop. |
| `public/product/` | 2x captures of `/operador` (deterministic executor, synthetic data). `whatsapp.png`, `bigquery.png`, `looker.png` are placeholders to replace (1440×810). |

```bash
npm run vo                 # regenerate all voiceover (or: npm run vo -- plan)
npm run studio             # preview; edit copy in the props panel
npm run render:launch      # out/korda-launch.mp4, h264, CRF 17
```
