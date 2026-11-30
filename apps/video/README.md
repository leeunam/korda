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
