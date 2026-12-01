// Scene order and timing on the beat grid. Each scene length is a whole number of beats,
// derived from its voiceover, so every cut lands on a beat.
import { BEAT, DUR, FPS } from "./motion";
import hook from "../public/vo/hook.json";
import chaos from "../public/vo/chaos.json";
import cost from "../public/vo/cost.json";
import reveal from "../public/vo/reveal.json";
import service from "../public/vo/service.json";
import human from "../public/vo/human.json";
import discovery from "../public/vo/discovery.json";
import plan from "../public/vo/plan.json";
import build from "../public/vo/build.json";
import ship from "../public/vo/ship.json";
import deliver from "../public/vo/deliver.json";
import honest from "../public/vo/honest.json";
import close from "../public/vo/close.json";

export type Alignment = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
export const ALIGN: Record<string, Alignment> = { hook, chaos, cost, reveal, service, human, discovery, plan, build, ship, deliver, honest, close };

export type TransitionKind = "fade" | "slide" | "wipe";
type SceneSpec = {
  id: keyof typeof ALIGN;
  minBeats: number; // floor for the visual
  voDelayBeats: number; // when the voiceover starts inside the scene
  tailBeats: number; // breathing room after the voiceover
  captions: boolean; // off where the on-screen text already says the line
  transitionIn?: TransitionKind;
};

const SPECS: SceneSpec[] = [
  { id: "hook", minBeats: 6, voDelayBeats: 0.25, tailBeats: 0.5, captions: false },
  { id: "chaos", minBeats: 9, voDelayBeats: 0.25, tailBeats: 0.5, captions: true, transitionIn: "fade" },
  { id: "cost", minBeats: 9, voDelayBeats: 0.25, tailBeats: 0.5, captions: true, transitionIn: "fade" },
  { id: "reveal", minBeats: 12, voDelayBeats: 4, tailBeats: 1.5, captions: false, transitionIn: "fade" },
  { id: "service", minBeats: 10, voDelayBeats: 0.25, tailBeats: 0.5, captions: true, transitionIn: "fade" },
  { id: "human", minBeats: 8, voDelayBeats: 0.5, tailBeats: 1.5, captions: false, transitionIn: "wipe" },
  { id: "discovery", minBeats: 10, voDelayBeats: 0.25, tailBeats: 0.5, captions: true, transitionIn: "slide" },
  { id: "plan", minBeats: 11, voDelayBeats: 0.25, tailBeats: 0.5, captions: true, transitionIn: "slide" },
  { id: "build", minBeats: 12, voDelayBeats: 0.25, tailBeats: 0.5, captions: true, transitionIn: "slide" },
  { id: "ship", minBeats: 11, voDelayBeats: 0.25, tailBeats: 1, captions: true, transitionIn: "slide" },
  { id: "deliver", minBeats: 7, voDelayBeats: 0.25, tailBeats: 1, captions: true, transitionIn: "wipe" },
  { id: "honest", minBeats: 6, voDelayBeats: 0.25, tailBeats: 0.5, captions: true, transitionIn: "fade" },
  { id: "close", minBeats: 10, voDelayBeats: 0.5, tailBeats: 3, captions: false, transitionIn: "fade" },
];

export const voSeconds = (id: string) => ALIGN[id].character_end_times_seconds.at(-1)!;

export const TIMELINE = (() => {
  let start = 0;
  return SPECS.map((s) => {
    const need = s.voDelayBeats + (voSeconds(s.id) * FPS) / BEAT + s.tailBeats;
    const nBeats = Math.max(s.minBeats, Math.ceil(need));
    const scene = { ...s, beats: nBeats, start, frames: nBeats * BEAT, voStart: start + Math.round(s.voDelayBeats * BEAT) };
    start += scene.frames;
    return scene;
  });
})();

export const TRANSITION_FRAMES = DUR.transition;
export const TOTAL_FRAMES = TIMELINE.reduce((sum, s) => sum + s.frames, 0) + TRANSITION_FRAMES;
export const sceneFrames = (id: string) => TIMELINE.find((s) => s.id === id)!.frames;

/** Frames (relative to the scene start) where each sentence of the voiceover begins. */
export function sentenceStarts(id: string): number[] {
  const scene = TIMELINE.find((s) => s.id === id)!;
  const a = ALIGN[id];
  const out = [0];
  a.characters.forEach((ch, i) => {
    if (i > 1 && a.characters[i - 1] === " " && /[.!?]/.test(a.characters[i - 2])) out.push(Math.round(a.character_start_times_seconds[i] * FPS));
  });
  return out.map((f) => f + (scene.voStart - scene.start));
}
