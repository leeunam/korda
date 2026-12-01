// Brand tokens: black and white only. Display serif from the landing hero, pixel font for support.
import { loadFont as loadSerif } from "@remotion/google-fonts/SourceSerif4";
import { loadFont as loadPixel } from "@remotion/google-fonts/Silkscreen";

const serif = loadSerif("normal", { weights: ["400", "600"], subsets: ["latin"] });
const pixel = loadPixel("normal", { weights: ["400"], subsets: ["latin"] });
export const fontsReady = Promise.all([serif.waitUntilDone(), pixel.waitUntilDone()]);

export const theme = {
  color: {
    bg: "#000000",
    fg: "#ffffff",
    muted: "rgba(255,255,255,0.62)",
    faint: "rgba(255,255,255,0.32)",
    line: "rgba(255,255,255,0.16)",
    surface: "#0c0c0d",
    scrim: "rgba(0,0,0,0.66)",
  },
  font: { display: serif.fontFamily, pixel: pixel.fontFamily },
  size: { hero: 132, title: 96, heading: 64, body: 44, caption: 36, label: 22, cell: 22 },
  tracking: { display: "-0.025em", pixel: "0.08em" },
  space: { safe: 80, unit: 8, gap: 24, gapLarge: 48 },
  radius: { frame: 16, pill: 999 },
  canvas: { w: 1920, h: 1080 },
} as const;

// Product frame: one rectangle shared by every product scene (16:9, inside the safe area).
export const productFrame = { x: 352, y: 216, w: 1216, h: 684 } as const;
