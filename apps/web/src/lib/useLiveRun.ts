"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { commandsFor, toRunEvents } from "./live";
import { caminhoProjeto, consultar, type Atividade, type Fonte, type Projeto } from "./operador";
import type { ApprovalStep } from "./player";
import type { EventStore } from "./store";

const POLL_MS = 1500;

/** Mirrors one operator project into the event store while `active`, and runs gate decisions. */
export function useLiveRun(store: EventStore, active: boolean) {
  const [projectId, setProjectId] = useState("");
  const [connected, setConnected] = useState<string | null>(null);
  const [projeto, setProjeto] = useState<Projeto | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const anchor = useRef(0); // set when connecting

  const refresh = useCallback(async (id: string, signal?: AbortSignal) => {
    const base = caminhoProjeto(id);
    const p = await consultar<Projeto>(base, undefined, signal);
    const atividade = p.run ? await consultar<Atividade>(base + "/runs/" + encodeURIComponent(p.run.run_id) + "/eventos", undefined, signal) : null;
    if (signal?.aborted) return;
    setProjeto(p);
    store.replace(toRunEvents(p, atividade, anchor.current));
    setError("");
  }, [store]);

  useEffect(() => {
    if (!active || !connected) return;
    const control = new AbortController();
    let waiting = false;
    const tick = async () => {
      if (waiting) return;
      waiting = true;
      try { await refresh(connected, control.signal); }
      catch (e) { if (!control.signal.aborted) setError((e as Error).message); }
      finally { waiting = false; }
    };
    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => { control.abort(); clearInterval(timer); };
  }, [active, connected, refresh]);

  const run = async (op: () => Promise<void>) => {
    setBusy(true);
    try { await op(); setError(""); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const connect = () => run(async () => {
    const id = projectId.trim();
    if (!id) throw new Error("Enter the project id.");
    anchor.current = Date.now();
    store.replace([]);
    setConnected(id);
    await refresh(id);
  });

  /** Imports the latest frozen interview revision, which produces the plan for approval 1. */
  const importLatest = () => run(async () => {
    if (!connected) return;
    const base = caminhoProjeto(connected);
    const fonte = await consultar<Fonte>(base + "/fonte");
    await consultar<Projeto>(base + "/importar", { revision: fonte.revision, context_sha256: fonte.sha256 });
    await refresh(connected);
  });

  const decide = (step: ApprovalStep, pessoa: string) => run(async () => {
    if (!connected || !projeto) return;
    if (!pessoa.trim()) throw new Error("Enter who is approving before deciding.");
    for (const c of commandsFor(step, projeto, pessoa.trim())) {
      await consultar<Projeto>(caminhoProjeto(connected) + "/" + c.acao, c.dados);
    }
    await refresh(connected);
  });

  return { projectId, setProjectId, connected, projeto, error, busy, connect, importLatest, decide };
}
