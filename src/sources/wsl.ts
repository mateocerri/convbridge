import { join } from "node:path";

/**
 * Generic bridge to a WSL distro: path mapping and running a Python script inside it.
 * Each source ships its own script next to this file (e.g. opencode_wsl.py) and calls
 * runWslPython with it. Sources that are plain files (Claude Code's JSONL) need none of
 * this: they are read over \\wsl.localhost like any other folder.
 */

export interface WslLocation {
  distro: string;
  /** Linux path of the file the script works on. */
  path: string;
}

const UNC = /^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)\\(.+)$/i;

/** \\wsl.localhost\Debian\home\mateo\x.db -> { distro: "Debian", path: "/home/mateo/x.db" } */
export function parseWslUnc(path: string): WslLocation {
  const m = UNC.exec(path);
  if (!m) throw new Error(`no es una ruta WSL: ${path}`);
  return { distro: m[1], path: "/" + m[2].replace(/\\/g, "/") };
}

/** C:\Users\x\convbridge\src -> /mnt/c/Users/x/convbridge/src */
export function toWslMountPath(winPath: string): string {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(winPath);
  if (!m) throw new Error(`no es una ruta de Windows: ${winPath}`);
  return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}`;
}

/**
 * Runs `python3 <script> <args...> <loc.path>` inside the distro and parses its stdout as
 * JSON. `script` is a Windows path (the script runs from the Windows checkout through /mnt).
 * `stdin` is passed as-is, for requests too large for the command line.
 */
export function runWslPython(
  loc: WslLocation,
  script: string,
  args: string[],
  stdin = "",
): unknown {
  const proc = Bun.spawnSync(
    ["wsl.exe", "-d", loc.distro, "--", "python3", toWslMountPath(script), ...args, loc.path],
    { stdin: Buffer.from(stdin) },
  );
  if (proc.exitCode !== 0) {
    const err = new TextDecoder().decode(proc.stderr).trim();
    throw new Error(err || `wsl exit ${proc.exitCode}`);
  }
  return JSON.parse(new TextDecoder().decode(proc.stdout));
}

/** Absolute path of a script that sits next to the calling source module. */
export function sourceScript(importMetaDir: string, name: string): string {
  return join(importMetaDir, name);
}
