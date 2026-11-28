import type { Source, Test } from "../core/types";
import { runProbes, type ReferenceImage } from "./probeRunner";

/** At most this many product photos go with the frame for one test, to keep the call small. */
const MAX_REFERENCES = 2;

export interface EscalationResult {
  /** Answers from the cloud, by probe id. Tests whose call failed have none. */
  answers: Record<string, string>;
  /** Ids of tests whose cloud call failed. They stay UNCERTAIN. */
  failed: string[];
  /** First error message, for the seller. */
  error?: string;
}

/** The shop's product photos that show the right item for this test. */
export function referencesFor(test: Test, sources: Source[]): ReferenceImage[] {
  const ids = test.referenceSourceIds ?? [];
  return sources
    .filter((s) => s.kind === "product" && ids.includes(s.id))
    .slice(0, MAX_REFERENCES)
    .map((s) => ({ data: s.data, mimeType: s.mimeType }));
}

/**
 * Cloud re-check at seal. Each test is asked in its own call, with its own reference photos after
 * the frame, so one test's product photos never sit next to another test's questions. The calls run
 * in parallel. The cloud only answers the questions; the verdict is decided by code afterwards.
 */
export async function escalate(tests: Test[], frame: string, sources: Source[]): Promise<EscalationResult> {
  const runs = await Promise.allSettled(
    tests.map((t) => runProbes(t.probes, frame, "cloud", "escalate", referencesFor(t, sources))),
  );
  const answers: Record<string, string> = {};
  const failed: string[] = [];
  let error: string | undefined;
  runs.forEach((r, i) => {
    if (r.status === "fulfilled") Object.assign(answers, r.value.answers);
    else {
      failed.push(tests[i].id);
      error ??= r.reason instanceof Error ? r.reason.message : String(r.reason);
    }
  });
  return { answers, failed, error };
}
