import { useEffect, useRef, useState } from "react";
import { continueRender, delayRender } from "remotion";

/** Same effect as the site's PixelText: draw at full size, downsample to a pixel grid, binarize alpha. */
export function PixelText({ text, fontFamily, fontSize, ready }: { text: string; fontFamily: string; fontSize: number; ready: Promise<unknown> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [handle] = useState(() => delayRender("pixel text"));
  const W = Math.ceil(fontSize * text.length * 0.62);
  const H = Math.ceil(fontSize * 1.4);

  useEffect(() => {
    ready.then(() => {
      const canvas = ref.current!;
      const px = Math.max(2, fontSize / 30);
      const w = Math.ceil(W / px), h = Math.ceil(H / px);
      canvas.width = w; canvas.height = h;
      const full = document.createElement("canvas");
      full.width = W; full.height = H;
      const f = full.getContext("2d")!;
      f.font = `400 ${fontSize}px ${fontFamily}`;
      f.letterSpacing = `${-0.02 * fontSize}px`;
      f.fillStyle = "#fff";
      f.textAlign = "center";
      f.textBaseline = "middle";
      f.fillText(text, W / 2, H / 2);
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(full, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > 100 ? 255 : 0;
      ctx.putImageData(img, 0, 0);
      continueRender(handle);
    });
  }, [text, fontFamily, fontSize, ready, W, H, handle]);

  return <canvas ref={ref} style={{ width: W, height: H, imageRendering: "pixelated", display: "block", margin: "0 auto" }} />;
}
