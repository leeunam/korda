// Korda launch video: 1920x1080, 60 fps, cuts on a 120 BPM grid.
import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from "remotion";
import { TransitionSeries, linearTiming, type TransitionPresentation } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { Captions } from "./components/Captions";
import { ENTER, EXIT, FPS, INOUT } from "./motion";
import { theme } from "./theme";
import { TIMELINE, TOTAL_FRAMES, TRANSITION_FRAMES, TransitionKind, voSeconds } from "./timeline";
import { Hook } from "./scenes/Hook";
import { Chaos } from "./scenes/Chaos";
import { Cost } from "./scenes/Cost";
import { Reveal } from "./scenes/Reveal";
import { Service } from "./scenes/Service";
import { Human } from "./scenes/Human";
import { Discovery } from "./scenes/Discovery";
import { Plan } from "./scenes/Plan";
import { Build } from "./scenes/Build";
import { Ship } from "./scenes/Ship";
import { Deliver } from "./scenes/Deliver";
import { Honest } from "./scenes/Honest";
import { Close } from "./scenes/Close";

export const defaultCopy = {
  hook: ["Every company wants AI.", "Almost none have the data ready."] as [string, string],
  chaos: "Your data is a mess.",
  cost: ["Weeks of manual cleanup.", "Rework after every delivery.", "AI projects stall."],
  reveal: { title: "Korda", tagline: "Your data, ready for AI." },
  service: { title: "Service as a Software, for data.", nodes: ["Extract", "Clean", "Model", "Deliver"], note: "AI agents do the heavy lifting" },
  human: { line1: "Human judgment,", line2: "agent hands." },
  discovery: { step: "01 / Discovery · live /run", title: "Every answer, frozen as evidence." },
  plan: { step: "02 / Plan", title: "A versioned plan. You approve." },
  build: { step: "03 / Build", title: "Agents build it. Tests prove it." },
  ship: {
    step: "04 / Ship",
    title: "Approve again. It ships.",
    kpis: [
      { label: "FREIGHT / DELIVERY", value: 205.26, prefix: "R$ ", decimals: 2 },
      { label: "OTIF", value: 86.03, suffix: "%", decimals: 2 },
      { label: "FLEET OCCUPANCY", value: 66.47, suffix: "%", decimals: 2 },
    ],
  },
  deliver: { title: "Published straight to BigQuery.", video: "big_query.mov", label: "05 / Deliver" },
  honest: { title: "Demo: synthetic logistics data.", note: "Deterministic executor · no LLM calls in this run" },
  close: { tagline: "Your data, ready for AI.", credits: "Team Undefined · Hack Brasil 2026 · github.com/leeunam/korda" },
};
export type LaunchProps = { copy: typeof defaultCopy; musicVolume: number; sfx: boolean };

// Optional audio slots. Set a path to null to mute a slot.
const AUDIO = {
  music: "music/track.mp3" as string | null,
  whoosh: "sfx/whoosh.mp3" as string | null,
  pop: "sfx/pop.mp3" as string | null,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function transition(kind: TransitionKind): TransitionPresentation<any> {
  if (kind === "slide") return slide({ direction: "from-right" });
  if (kind === "wipe") return wipe({ direction: "from-left" });
  return fade();
}

export const Launch: React.FC<LaunchProps> = ({ copy, musicVolume, sfx }) => {
  const c = copy;
  const body: Record<string, React.ReactNode> = {
    hook: <Hook lines={c.hook} />,
    chaos: <Chaos title={c.chaos} />,
    cost: <Cost lines={c.cost} />,
    reveal: <Reveal {...c.reveal} />,
    service: <Service {...c.service} />,
    human: <Human {...c.human} />,
    discovery: <Discovery {...c.discovery} />,
    plan: <Plan {...c.plan} />,
    build: <Build {...c.build} />,
    ship: <Ship {...c.ship} />,
    deliver: <Deliver {...c.deliver} />,
    honest: <Honest {...c.honest} />,
    close: <Close {...c.close} />,
  };
  const reveal = TIMELINE.find((s) => s.id === "reveal")!;
  const close = TIMELINE.find((s) => s.id === "close")!;
  // Minimal SFX: one soft pop on each logo reveal, a quiet whoosh only on wipes.
  const pops = [reveal.voStart, close.voStart - 6];
  // Music ducks under the voiceover (eased in and out around each line).
  const vo = TIMELINE.map((s) => [s.voStart, s.voStart + Math.round(voSeconds(s.id) * FPS)] as const);
  const duck = (f: number) =>
    Math.max(0, ...vo.map(([a, b]) => Math.min(interpolate(f, [a - 12, a], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT }), interpolate(f, [b, b + 24], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT }))));
  const musicVol = (f: number) =>
    musicVolume *
    (1 - 0.45 * duck(f)) *
    interpolate(f, [0, FPS * 1.5], [0, 1], { extrapolateRight: "clamp", easing: ENTER }) *
    interpolate(f, [TOTAL_FRAMES - FPS * 3, TOTAL_FRAMES], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EXIT });

  return (
    <AbsoluteFill style={{ background: theme.color.bg, color: theme.color.fg }}>
      <TransitionSeries>
        {TIMELINE.flatMap((s, i) => {
          const items = [];
          if (i > 0 && s.transitionIn) {
            items.push(
              <TransitionSeries.Transition key={`t-${s.id}`} presentation={transition(s.transitionIn)} timing={linearTiming({ durationInFrames: TRANSITION_FRAMES, easing: INOUT })} />,
            );
          }
          items.push(
            <TransitionSeries.Sequence key={s.id} durationInFrames={s.frames + TRANSITION_FRAMES} name={s.id}>
              {body[s.id]}
            </TransitionSeries.Sequence>,
          );
          return items;
        })}
      </TransitionSeries>

      <Captions />

      {AUDIO.music && <Audio src={staticFile(AUDIO.music)} volume={musicVol} />}
      {TIMELINE.map((s) => (
        <Sequence key={`vo-${s.id}`} from={s.voStart} name={`vo ${s.id}`}>
          {/* EQ'd voiceover (scripts/eq_vo.py): low-mid cut + presence, so it doesn't sound boxed in. */}
          <Audio src={staticFile(`vo/${s.id}.wav`)} />
        </Sequence>
      ))}
      {sfx && AUDIO.whoosh &&
        TIMELINE.filter((s) => s.transitionIn === "wipe").map((s) => (
          <Sequence key={`wh-${s.id}`} from={Math.max(0, s.start - 8)} durationInFrames={FPS}>
            <Audio src={staticFile(AUDIO.whoosh!)} volume={0.08} />
          </Sequence>
        ))}
      {sfx && AUDIO.pop &&
        pops.map((f, i) => (
          <Sequence key={`pop-${i}`} from={f} durationInFrames={FPS}>
            <Audio src={staticFile(AUDIO.pop!)} volume={0.1} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};
