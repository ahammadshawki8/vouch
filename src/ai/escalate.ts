import { friendlyError } from "../lib/errors";
import type { Source, Test } from "../core/types";
import { runProbes, type ReferenceImage } from "./probeRunner";

/**
 * Product photos sent with the frame for one test. Off: measured Nov 29 on the photo benchmark
 * (order4, black bottle packed instead of the clear one), "Is there a black water bottle?" was
 * answered "no" in 13 of 13 cloud calls with the clear bottle's product photo attached and "yes"
 * in 6 of 6 without it. The model answered about the product photo instead of the parcel, which
 * turns a wrong parcel into an approval. The option stays for future measurement.
 */
const MAX_REFERENCES = 0;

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
 * Cloud re-check at seal. Each test is asked in its own call, on the frame alone (reference photos
 * are off, see MAX_REFERENCES). The calls run in parallel. The cloud only answers the questions;
 * the verdict is decided by code afterwards.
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
      error ??= friendlyError(r.reason);
    }
  });
  return { answers, failed, error };
}
