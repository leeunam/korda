import { AbsoluteFill, Audio, Easing, Freeze, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { loadFont } from "@remotion/google-fonts/SourceSerif4";
import roteiro from "./roteiro.json";
import problema from "../public/gen/problema.json";
import solucao from "../public/gen/solucao.json";
import descoberta from "../public/gen/descoberta.json";
import plano from "../public/gen/plano.json";
import execucao from "../public/gen/execucao.json";
import entrega from "../public/gen/entrega.json";
import arquitetura from "../public/gen/arquitetura.json";
import fechamento from "../public/gen/fechamento.json";

export const FPS = 30;
const { fontFamily } = loadFont("normal", { weights: ["400"], subsets: ["latin"] });
const MONO = "ui-monospace, Menlo, monospace";
const GRAY = "#c6c6ca";
const DIM = "#6e6e75";
const GREEN = "#4ade80";
const OUT = Easing.bezier(0.16, 1, 0.3, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

type Alinhamento = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
const ALINHAMENTOS: Record<string, Alinhamento> = { problema, solucao, descoberta, plano, execucao, entrega, arquitetura, fechamento };

const LEAD = 0.35; // silêncio antes da fala
const TAIL = 0.55; // respiro depois da fala
const fala = (id: string) => ALINHAMENTOS[id].character_end_times_seconds.at(-1)!;
const CENAS = roteiro.cenas.map((c) => ({ ...c, dur: LEAD + fala(c.id) + TAIL }));
export const DURACAO_FRAMES = CENAS.reduce((s, c) => s + Math.round(c.dur * FPS), 0);

function riseIn(t: number, delay: number, dist = 14) {
  const p = interpolate(t, [delay, delay + 0.9], [0, 1], { ...clamp, easing: OUT });
  return { opacity: p, transform: `translateY(${(1 - p) * dist}px)`, filter: `blur(${(1 - p) * 6}px)` };
}

const Rotulo = ({ children, t, delay = 0 }: { children: React.ReactNode; t: number; delay?: number }) => (
  <div style={{ fontFamily: MONO, fontSize: 24, letterSpacing: "0.06em", textTransform: "uppercase", color: GRAY, ...riseIn(t, delay) }}>{children}</div>
);

// ---------- Legendas: frases curtas a partir do alinhamento por caractere ----------
type Frase = { texto: string; de: number; ate: number };
function frases(a: Alinhamento): Frase[] {
  const palavras: { w: string; de: number; ate: number }[] = [];
  let atual = "", de = 0;
  a.characters.forEach((ch, i) => {
    if (ch === " ") { if (atual) palavras.push({ w: atual, de, ate: a.character_end_times_seconds[i - 1] }); atual = ""; return; }
    if (!atual) de = a.character_start_times_seconds[i];
    atual += ch;
  });
  if (atual) palavras.push({ w: atual, de, ate: a.character_end_times_seconds.at(-1)! });
  const out: Frase[] = [];
  let grupo: typeof palavras = [];
  const fecha = () => { if (grupo.length) out.push({ texto: grupo.map((p) => p.w).join(" "), de: grupo[0].de, ate: grupo.at(-1)!.ate }); grupo = []; };
  for (const p of palavras) {
    grupo.push(p);
    const len = grupo.map((g) => g.w).join(" ").length;
    if (/[.!?]$/.test(p.w) || (/[,:]$/.test(p.w) && len > 22) || len > 46) fecha();
  }
  fecha();
  return out;
}

const Legenda = ({ id, t }: { id: string; t: number }) => {
  const s = t - LEAD;
  const lista = frases(ALINHAMENTOS[id]);
  const f = lista.find((x, i) => s >= x.de - 0.05 && s < (lista[i + 1]?.de ?? x.ate + 0.4));
  if (!f) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 64, pointerEvents: "none" }}>
      <div style={{ fontFamily: "Inter, system-ui, sans-serif", fontSize: 40, fontWeight: 500, color: "#fff", background: "rgba(0,0,0,0.72)", padding: "10px 22px", borderRadius: 10, maxWidth: 1500, textAlign: "center", lineHeight: 1.3 }}>
        {f.texto}
      </div>
    </AbsoluteFill>
  );
};

// ---------- Cenas de motion ----------
function Problema({ t }: { t: number }) {
  const etapas = ["Reunião", "Regras", "Construção", "Entrega"];
  const volta = interpolate(t, [9.5, 11.5], [0, 1], { ...clamp, easing: OUT });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 70 }}>
      <Rotulo t={t} delay={0.2}>O problema</Rotulo>
      <h1 style={{ fontFamily, fontWeight: 400, fontSize: 92, margin: 0, letterSpacing: "-0.02em", ...riseIn(t, 0.4) }}>O ciclo do retrabalho</h1>
      <div style={{ position: "relative", display: "flex", gap: 48, alignItems: "center" }}>
        {etapas.map((e, i) => {
          const falhou = i === 3 && t > 8.2;
          return (
            <div key={e} style={{ display: "flex", alignItems: "center", gap: 48, ...riseIn(t, 2.2 + i * 1.4) }}>
              <div style={{ border: `2px solid ${falhou ? "#f87171" : "#3a3a40"}`, color: falhou ? "#f87171" : "#fff", borderRadius: 14, padding: "22px 34px", fontFamily, fontSize: 40, background: "#111114" }}>
                {e}{falhou ? " ✕" : ""}
              </div>
              {i < 3 && <div style={{ fontFamily: MONO, fontSize: 36, color: DIM }}>→</div>}
            </div>
          );
        })}
        <svg width={1200} height={120} style={{ position: "absolute", left: 0, right: 0, margin: "0 auto", top: 110, overflow: "visible" }}>
          <path d="M 1080 0 C 1080 110, 120 110, 120 0" fill="none" stroke="#f87171" strokeWidth={3} strokeDasharray="1400" strokeDashoffset={1400 * (1 - volta)} />
        </svg>
      </div>
      <div style={{ fontFamily: MONO, fontSize: 26, color: "#f87171", marginTop: 40, ...riseIn(t, 10.5) }}>OTIF sem completude · volta tudo para o começo</div>
    </AbsoluteFill>
  );
}

function Solucao({ t }: { t: number }) {
  const passos: [string, string][] = [["Entender", "evidências e lacunas"], ["Planejar", "plano versionado"], ["Construir e testar", "sandbox isolada"], ["Entregar", "destino definido"]];
  // Aprovação 1 entre Planejar e Construir; aprovação 2 entre Construir e Entregar.
  const portao = (i: number) => (i === 1 ? 1 : i === 2 ? 2 : null);
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 80 }}>
      <Img src={staticFile("korda-wordmark-white.svg")} style={{ width: 380, ...riseIn(t, 0.2, 20) }} />
      <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
        {passos.map(([titulo, sub], i) => (
          <div key={titulo} style={{ display: "flex", alignItems: "center" }}>
            <div style={{ width: 330, height: 170, boxSizing: "border-box", padding: "26px 26px", border: "1px solid #3a3a40", borderRadius: 16, background: "#111114", ...riseIn(t, 2.0 + i * 1.6) }}>
              <div style={{ fontFamily: MONO, fontSize: 20, color: DIM }}>0{i + 1}</div>
              <div style={{ fontFamily, fontSize: 36, marginTop: 8, whiteSpace: "nowrap" }}>{titulo}</div>
              <div style={{ fontFamily: MONO, fontSize: 19, color: GRAY, marginTop: 10 }}>{sub}</div>
            </div>
            {i < 3 && (
              <div style={{ width: 130, height: 110, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
                {portao(i) ? (
                  <div style={{ fontFamily: MONO, fontSize: 17, color: GREEN, border: `1px solid ${GREEN}`, borderRadius: 999, padding: "4px 10px", whiteSpace: "nowrap", ...riseIn(t, 10 + i) }}>
                    ✓ aprov. {portao(i)}
                  </div>
                ) : null}
                <div style={{ fontFamily: MONO, fontSize: 32, color: DIM }}>→</div>
              </div>
            )}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
}

function Arquitetura({ t }: { t: number }) {
  const caixa = (titulo: string, sub: string, delay: number, destaque = false) => (
    <div style={{ width: 300, padding: "24px 24px", border: `${destaque ? 2 : 1}px solid ${destaque ? GREEN : "#3a3a40"}`, borderRadius: 16, background: "#111114", ...riseIn(t, delay) }}>
      <div style={{ fontFamily, fontSize: 36 }}>{titulo}</div>
      <div style={{ fontFamily: MONO, fontSize: 18, color: GRAY, marginTop: 10, lineHeight: 1.45, whiteSpace: "pre-line" }}>{sub}</div>
    </div>
  );
  const seta = (delay: number) => <div style={{ fontFamily: MONO, fontSize: 32, color: DIM, ...riseIn(t, delay) }}>→</div>;
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 70 }}>
      <Rotulo t={t} delay={0.2}>Arquitetura</Rotulo>
      <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
        {caixa("Descoberta", "WhatsApp · evidências\nrevisão com hash", 1.0)}
        {seta(2.2)}
        {caixa("Planejador", "regras · KPIs · testes\nplano versionado", 2.6)}
        {seta(3.8)}
        {caixa("Worker", "Docker sem rede\nDuckDB · dbt", 4.2, true)}
        {seta(6.2)}
        {caixa("Entrega", "BigQuery\nLooker Studio", 6.6)}
      </div>
      <div style={{ display: "flex", gap: 24, ...riseIn(t, 10.5) }}>
        {["sandbox sem rede", "testes protegidos", "até 3 correções", "2 aprovações humanas"].map((x) => (
          <div key={x} style={{ fontFamily: MONO, fontSize: 22, color: GREEN, border: "1px solid #24452f", borderRadius: 999, padding: "8px 18px" }}>✓ {x}</div>
        ))}
      </div>
    </AbsoluteFill>
  );
}

function Fechamento({ t }: { t: number }) {
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 40 }}>
      <Img src={staticFile("korda-wordmark-white.svg")} style={{ width: 520, ...riseIn(t, 0.2, 20) }} />
      <div style={{ fontFamily, fontSize: 64, letterSpacing: "-0.02em", ...riseIn(t, 1.2) }}>Da conversa ao dado confiável.</div>
      <div style={{ fontFamily: MONO, fontSize: 24, letterSpacing: "0.06em", textTransform: "uppercase", color: GRAY, ...riseIn(t, 2.6) }}>Equipe Undefined · Hack Brasil 2026</div>
      <div style={{ fontFamily: MONO, fontSize: 20, color: DIM, ...riseIn(t, 3.4) }}>github.com/leeunam/korda</div>
    </AbsoluteFill>
  );
}

// ---------- Gravação do painel ----------
const PASSOS_TELA: Record<string, string> = { descoberta: "01 · Descoberta", plano: "02 · Plano e aprovação 1", execucao: "03 · Execução na sandbox", entrega: "04 · Aprovação 2 e entrega" };

function Tela({ de, ate, dur, id, t, frame }: { de: number; ate: number; dur: number; id: string; t: number; frame: number }) {
  const clip = ate - de;
  const rate = Math.min(1.5, Math.max(0.6, clip / dur));
  const fimFrame = Math.floor((clip / rate) * FPS) - 1;
  const video = <OffthreadVideo src={staticFile("gen/painel.webm")} startFrom={Math.round(de * FPS)} playbackRate={rate} muted style={{ width: "100%", display: "block" }} />;
  const zoom = interpolate(t, [0, dur], [1, 1.05]);
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <div style={{ width: 1440, borderRadius: 18, overflow: "hidden", border: "1px solid #2a2a30", boxShadow: "0 30px 120px rgba(0,0,0,0.6)", transform: `scale(${zoom})`, marginTop: -90 }}>
        <div style={{ height: 52, background: "#141417", display: "flex", alignItems: "center", gap: 8, padding: "0 20px" }}>
          {[0, 1, 2].map((i) => <div key={i} style={{ width: 12, height: 12, borderRadius: 6, background: "#3a3a40" }} />)}
          <div style={{ fontFamily: MONO, fontSize: 20, letterSpacing: "0.06em", textTransform: "uppercase", color: "#fff", marginLeft: 20, ...riseIn(t, 0.1, 6) }}>{PASSOS_TELA[id]}</div>
          <div style={{ fontFamily: MONO, fontSize: 16, color: DIM, marginLeft: "auto" }}>localhost/operador · gravação real · dados sintéticos</div>
        </div>
        {frame > fimFrame ? <Freeze frame={fimFrame}>{video}</Freeze> : video}
      </div>
    </AbsoluteFill>
  );
}

function Cena({ cena }: { cena: (typeof CENAS)[number] }) {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const fade = Math.min(interpolate(t, [0, 0.35], [0, 1], clamp), interpolate(t, [cena.dur - 0.3, cena.dur], [1, 0], clamp));
  let corpo: React.ReactNode = null;
  if (cena.id === "problema") corpo = <Problema t={t} />;
  else if (cena.id === "solucao") corpo = <Solucao t={t} />;
  else if (cena.id === "arquitetura") corpo = <Arquitetura t={t} />;
  else if (cena.id === "fechamento") corpo = <Fechamento t={t} />;
  else corpo = <Tela de={cena.de!} ate={cena.ate!} dur={cena.dur} id={cena.id} t={t} frame={frame} />;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: fade }}>{corpo}</AbsoluteFill>
      <Sequence from={Math.round(LEAD * FPS)}><Audio src={staticFile(`gen/${cena.id}.mp3`)} /></Sequence>
      <Legenda id={cena.id} t={t} />
    </AbsoluteFill>
  );
}

export const Submissao = () => {
  let inicio = 0;
  return (
    <AbsoluteFill style={{ background: "#000", color: "#fff", overflow: "hidden" }}>
      {CENAS.map((cena) => {
        const dur = Math.round(cena.dur * FPS);
        const el = (
          <Sequence key={cena.id} from={inicio} durationInFrames={dur} name={cena.id}>
            <Cena cena={cena} />
          </Sequence>
        );
        inicio += dur;
        return el;
      })}
    </AbsoluteFill>
  );
};
