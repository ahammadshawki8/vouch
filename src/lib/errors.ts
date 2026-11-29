/**
 * Errors in the seller's words. Model and network errors arrive as long technical messages
 * (status codes, JSON, URLs); the seller needs to know what happened and what to do.
 */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (/\b429\b|quota|rate.?limit|resource.?exhausted/i.test(raw)) {
    return "Gemini in the cloud is busy right now. Vouch tries again in a moment.";
  }
  if (/app.?check|\b401\b|\b403\b|unauthori[sz]ed|permission/i.test(raw)) {
    return "The cloud refused this request. Reload the page and try again.";
  }
  if (/failed to fetch|network|offline|timed? ?out|timeout|\b50[234]\b/i.test(raw)) {
    return "The connection dropped. Vouch tries again when it is back.";
  }
  // Anything else: the first sentence, kept short.
  const first = raw.split(/(?<=[.!?])\s/)[0] ?? raw;
  return first.length > 160 ? `${first.slice(0, 157)}...` : first;
}
