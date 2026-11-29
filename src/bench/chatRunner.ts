import type { Source } from "../core/types";
import { scoreChat, type ChatCase, type ChatScore } from "../core/chatBench";
import { checkLabel } from "../core/gate";
import { compileOrder } from "../ai/compiler";
import { toBase64 } from "../lib/files";
import { cloudBudget } from "./runner";

/** The chat benchmark: compile every chat in bench/chats/chats.json and compare with the answer. Cloud only. */

export interface ChatRun {
  score: ChatScore;
  ms: number;
  attempts: number;
  /** What the compiler produced, as the seller would read it. */
  checks: string[];
  /** Validation errors on the first attempt, which the compiler then repaired. */
  repaired?: string[];
  error?: string;
}

export async function loadChats(): Promise<ChatCase[]> {
  const res = await fetch("/bench/chats/chats.json");
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return [];
  return (await res.json()) as ChatCase[];
}

async function sourcesFor(c: ChatCase): Promise<Source[]> {
  const sources: Source[] = [{ id: "S1", kind: "text", name: "Pasted chat", mimeType: "text/plain", data: c.chat }];
  if (c.voice) {
    const blob = await (await fetch(`/bench/chats/voice/${c.voice}`)).blob();
    sources.push({ id: "S2", kind: "audio", name: c.voice, mimeType: "audio/ogg", data: await toBase64(blob) });
  }
  return sources;
}

export async function runChat(c: ChatCase): Promise<ChatRun> {
  const start = performance.now();
  try {
    await cloudBudget(2);
    const { suite, attempts, warnings } = await compileOrder(await sourcesFor(c));
    return {
      score: scoreChat(c, suite),
      ms: Math.round(performance.now() - start),
      attempts,
      checks: suite.tests.map((t) => `${t.type} ${checkLabel(t)}`),
      ...(attempts > 1 ? { repaired: warnings } : {}),
    };
  } catch (e) {
    const missing = c.expected.map((x) => x.kind);
    return {
      score: {
        id: c.id,
        language: c.language,
        exact: false,
        found: 0,
        expected: missing.length,
        extra: [],
        missing,
        changesCaught: !c.expected.some((x) => x.kind === "NOT"),
        sellerFixes: missing.length,
      },
      ms: Math.round(performance.now() - start),
      attempts: 0,
      checks: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
