import { useEffect, useMemo, useState } from "react";
import {
  CONFIG_NAMES,
  DEFAULT_CLOUD_CALL_USD,
  SCENES,
  resultsTable,
  scoreConfig,
  type BenchConfig,
  type SceneRun,
} from "../core/bench";
import { checkLabel } from "../core/gate";
import { CHECK_MODEL, COMPILER_MODEL } from "../firebase/app";
import { loadOrders, prepareOrder, runScene, type BenchOrder, type PreparedOrder } from "./runner";
import { loadChats, runChat, type ChatRun } from "./chatRunner";
import { summarizeChats } from "../core/chatBench";

/** Development only: run the benchmark on the photos in bench/data. Progress survives a reload. */

const CONFIGS: BenchConfig[] = ["A", "B", "C", "D", "E"];
const PREPARED_KEY = "vouch-bench-prepared";
const RUNS_KEY = "vouch-bench-runs";
const CHATS_KEY = "vouch-bench-chats";

const load = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
};

export function BenchScreen() {
  const [orders, setOrders] = useState<BenchOrder[] | null>(null);
  const [prepared, setPrepared] = useState<Record<string, PreparedOrder>>(() => load(PREPARED_KEY, {}));
  const [runs, setRuns] = useState<SceneRun[]>(() => load(RUNS_KEY, []));
  const [chatRuns, setChatRuns] = useState<ChatRun[]>(() => load(CHATS_KEY, []));
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const say = (s: string) => setLog((l) => [...l.slice(-14), `${new Date().toLocaleTimeString()}  ${s}`]);

  useEffect(() => {
    void loadOrders().then(setOrders);
  }, []);

  const scores = useMemo(() => CONFIGS.map((c) => scoreConfig(c, runs)).filter((s) => s.scenes > 0), [runs]);
  const planned = (orders ?? []).reduce((n, o) => n + Object.keys(o.scenes).length * CONFIGS.length, 0);

  const prepare = async () => {
    if (!orders) return;
    setBusy(true);
    try {
      const next = { ...prepared };
      for (const o of orders) {
        if (next[o.id]) continue;
        if (!o.chat) {
          say(`${o.id}: no chat.txt yet, skipped`);
          continue;
        }
        next[o.id] = await prepareOrder(o, say);
        localStorage.setItem(PREPARED_KEY, JSON.stringify(next));
        setPrepared({ ...next });
        const v = next[o.id].validated.validation;
        say(`${o.id}: ready. Questions: ${v?.passed ?? 0} passed, ${v?.rewritten ?? 0} rewritten, ${v?.rerouted ?? 0} to the cloud`);
      }
    } catch (e) {
      say(`Stopped: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!orders) return;
    setBusy(true);
    let all = [...runs];
    const done = new Set(all.map((r) => `${r.config}|${r.order}|${r.scene}`));
    try {
      for (const o of orders) {
        const p = prepared[o.id];
        if (!p) continue;
        for (const scene of SCENES) {
          if (!o.scenes[scene]) continue;
          for (const config of CONFIGS) {
            if (done.has(`${config}|${o.id}|${scene}`)) continue;
            say(`${o.id} ${scene}: config ${config}`);
            const r = await runScene(config, o, p, scene);
            all = [...all, r];
            localStorage.setItem(RUNS_KEY, JSON.stringify(all));
            setRuns(all);
          }
        }
      }
      say("Benchmark finished.");
    } catch (e) {
      say(`Stopped: ${e instanceof Error ? e.message : String(e)}. Press Run again to continue.`);
    } finally {
      setBusy(false);
    }
  };

  const chatSummary = useMemo(() => (chatRuns.length ? summarizeChats(chatRuns.map((r) => r.score)) : null), [chatRuns]);

  const runChats = async () => {
    setBusy(true);
    try {
      const chats = await loadChats();
      let all = [...chatRuns];
      const done = new Set(all.map((r) => r.score.id));
      for (const c of chats) {
        if (done.has(c.id)) continue;
        say(`chat ${c.id} (${c.language}${c.voice ? ", voice note" : ""})`);
        const r = await runChat(c);
        say(`chat ${c.id}: ${r.score.exact ? "exact" : `missing ${r.score.missing.join(", ") || "none"}; extra ${r.score.extra.join(", ") || "none"}`}${r.error ? ` (error: ${r.error})` : ""}`);
        all = [...all, r];
        localStorage.setItem(CHATS_KEY, JSON.stringify(all));
        setChatRuns(all);
      }
      say("Chat benchmark finished.");
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const results = {
      generatedAt: new Date().toISOString(),
      models: { compiler: COMPILER_MODEL, check: CHECK_MODEL, device: "Gemini Nano (Chrome built-in)" },
      cloudCallUsd: DEFAULT_CLOUD_CALL_USD,
      configs: CONFIG_NAMES,
      orders: (orders ?? []).map((o) => ({
        id: o.id,
        items: o.line,
        scenes: Object.keys(o.scenes),
        summary: prepared[o.id]?.compiled.summary,
        validation: prepared[o.id]?.validated.validation,
        tests: prepared[o.id]?.validated.tests.map((t) => ({
          id: t.id,
          type: t.type,
          check: checkLabel(t),
          oracle: t.oracle,
          validation: t.validation,
          questions: t.probes.map((q) => q.question),
          compiledQuestions: prepared[o.id]?.compiled.tests.find((c) => c.id === t.id)?.probes.map((q) => q.question),
        })),
      })),
      scores,
      table: resultsTable(scores),
      runs,
      chats: chatSummary ? { summary: chatSummary, runs: chatRuns } : null,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(results, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "results.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const reset = () => {
    if (!confirm("Forget the prepared orders and every result in this browser?")) return;
    localStorage.removeItem(PREPARED_KEY);
    localStorage.removeItem(RUNS_KEY);
    localStorage.removeItem(CHATS_KEY);
    setChatRuns([]);
    setPrepared({});
    setRuns([]);
  };

  const pct = (x: number) => `${Math.round(x * 100)}%`;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Benchmark</h1>
          <p className="page-lede">
            Photos from bench/data, judged by five configurations. Development only. Keep this tab in front while
            it runs.
          </p>
        </div>
      </div>

      {orders === null ? (
        <p className="muted">Reading bench/data...</p>
      ) : orders.length === 0 ? (
        <div className="note">No orders yet. Add photos and bench/data/orders.txt as described in bench/DATASET.md.</div>
      ) : (
        <ul className="blockers" style={{ marginBottom: 20 }}>
          {orders.map((o) => (
            <li key={o.id}>
              <b>{o.id}</b>: {Object.keys(o.scenes).length} of {SCENES.length} box photos,{" "}
              {o.sources.filter((s) => s.kind === "product").length} of 2 product photos,{" "}
              {o.chat ? "chat ready" : "no chat.txt"}, {prepared[o.id] ? "prepared" : "not prepared"}
            </li>
          ))}
        </ul>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <button className="btn primary" disabled={busy || !orders?.length} onClick={prepare}>
          1. Prepare orders
        </button>
        <button className="btn primary" disabled={busy || Object.keys(prepared).length === 0} onClick={run}>
          2. Run benchmark ({runs.length} of {planned} done)
        </button>
        <button className="btn primary" disabled={busy} onClick={runChats}>
          3. Chat benchmark ({chatRuns.length} done)
        </button>
        <button className="btn pill" disabled={runs.length === 0 && chatRuns.length === 0} onClick={download}>
          Download results.json
        </button>
        <button className="btn ghost" disabled={busy} onClick={reset}>
          Start over
        </button>
      </div>

      {log.length > 0 && (
        <pre className="note" style={{ whiteSpace: "pre-wrap", fontSize: 13, maxHeight: 280, overflow: "auto" }}>
          {log.join("\n")}
        </pre>
      )}

      {chatSummary && (
        <p className="note" style={{ marginTop: 16 }}>
          <b>Chats:</b> {chatSummary.chats} compiled. Exact match {pct(chatSummary.exactMatchRate)}, checks found{" "}
          {pct(chatSummary.recall)}, checks right {pct(chatSummary.precision)}, changes caught{" "}
          {pct(chatSummary.changesCaughtRate)}, seller fixes per chat {chatSummary.sellerFixesPerChat.toFixed(1)}. By language:{" "}
          {Object.entries(chatSummary.byLanguage)
            .map(([l, b]) => `${l} ${b.exact}/${b.chats}`)
            .join(", ")}
          .
        </p>
      )}

      {scores.length > 0 && (
        <table className="bench-table" style={{ width: "100%", borderCollapse: "collapse", marginTop: 20, fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th>Config</th>
              <th>What</th>
              <th>Photos</th>
              <th>False approvals</th>
              <th>False rejections</th>
              <th>Unsure</th>
              <th>Median time</th>
              <th>Cloud calls per parcel</th>
              <th>Cost per 1000</th>
            </tr>
          </thead>
          <tbody>
            {scores.map((s) => (
              <tr key={s.config}>
                <td>{s.config}</td>
                <td>{s.name}</td>
                <td>{s.scenes}</td>
                <td>{pct(s.falseApprovalRate)}</td>
                <td>{pct(s.falseRejectionRate)}</td>
                <td>{pct(s.unsureRate)}</td>
                <td>{(s.medianMs / 1000).toFixed(1)} s</td>
                <td>{s.cloudCallsPerParcel.toFixed(1)}</td>
                <td>${s.costPer1000.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
