import type { OpencodeSession } from "./opencode.ts";
import type { Turn } from "../text.ts";
import { runWslPython, sourceScript, type WslLocation } from "./wsl.ts";

/**
 * opencode databases inside a WSL distro. Reading them from Windows directly fails: SQLite
 * needs the -shm memory map, and \\wsl.localhost cannot provide it. opencode_wsl.py runs
 * inside the distro, where the database opens read-only without trouble. Nothing is copied.
 */

const SCRIPT = sourceScript(import.meta.dir, "opencode_wsl.py");

export function wslSessions(loc: WslLocation): OpencodeSession[] {
  return runWslPython(loc, SCRIPT, ["sessions"]) as OpencodeSession[];
}

/** afterBySession: session id -> last seq already indexed. */
export function wslTurns(
  loc: WslLocation,
  afterBySession: Record<string, number>,
): Record<string, { turns: Turn[]; lastSeq: number }> {
  return runWslPython(loc, SCRIPT, ["turns"], JSON.stringify(afterBySession)) as Record<
    string,
    { turns: Turn[]; lastSeq: number }
  >;
}
