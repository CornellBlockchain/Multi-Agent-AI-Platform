import { useEffect, useState } from "react";
import { isAbortError, type Backend } from "../api/client";
import type { Connection } from "../lib/runFollower";
import type { Setup } from "../types";

export interface Health {
  connection: Connection;
  /** What each service still needs, from the last successful check. */
  setup: Setup | null;
}

/**
 * Checks GET /api/health while no run is being polled (the run polling itself
 * reports connection status during a run).
 */
export function useHealth(backend: Backend, paused: boolean, intervalMs = 10_000): Health {
  const [health, setHealth] = useState<Health>({ connection: "unknown", setup: null });

  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    const check = async () => {
      try {
        const setup = await backend.health(controller.signal);
        setHealth({ connection: "online", setup });
      } catch (err) {
        if (isAbortError(err)) return;
        setHealth((h) => ({ connection: "offline", setup: h.setup }));
      }
      if (!controller.signal.aborted) timer = setTimeout(check, intervalMs);
    };
    void check();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [backend, paused, intervalMs]);

  return health;
}
