/**
 * Read from the server, but never make the seller wait on a slow or unreachable one.
 *
 * Firestore's default read waits for the server before falling back to its local cache. While the
 * backend cannot be reached (a bad connection, or the database not created yet) that wait measured
 * 1 to over 15 s per read, which left pages blank. Here the server gets `ms` to answer; after that
 * the cached copy is used. If the cache has nothing, the server answer is awaited after all.
 */
export const SERVER_WAIT_MS = 2500;

export async function fastRead<T>(
  server: () => Promise<T>,
  cache: () => Promise<T>,
  ms = SERVER_WAIT_MS,
): Promise<T> {
  const fromServer = server();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<"slow">((resolve) => {
    timer = setTimeout(() => resolve("slow"), ms);
  });
  const first = await Promise.race([
    fromServer.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    ),
    slow,
  ]);
  clearTimeout(timer);
  if (first !== "slow" && "value" in first) return first.value;
  try {
    return await cache();
  } catch {
    // Nothing cached. A server error is final; a slow server is still worth waiting for.
    if (first !== "slow") throw first.error;
    return fromServer;
  }
}
