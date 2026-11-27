// Every path agy-usage reads or writes, in one place.

import { homedir } from "node:os"
import { join } from "node:path"

// The XDG spec treats an empty variable as unset.
const fromEnv = (name: string, fallback: string) => {
  const value = process.env[name]
  if (value === undefined || value === "") {
    return fallback
  }
  return value
}

const runtimeDir = () => fromEnv("XDG_RUNTIME_DIR", join("/run/user", String(process.getuid?.() ?? 0)))

const cacheHome = () => fromEnv("XDG_CACHE_HOME", join(homedir(), ".cache"))

// Where the server listens and the CLI and the Omarchy plugin connect.
export const socketPath = () => join(runtimeDir(), "agy-usage", "server.sock")

// The last good snapshot, so a restarted server has data before its first agy run.
export const cachePath = () => join(cacheHome(), "agy-usage", "last.json")

// Overridable only so the tests can run a fake agy.
export const agyBin = () => fromEnv("AGY_BIN", "agy")

// The CLI, which the systemd unit runs as `bun <cliScript> serve`.
export const cliScript = join(import.meta.dir, "main.ts")

// The Omarchy plugin's checkout, which `plugin install` links into the plugins dir.
export const pluginRoot = join(import.meta.dir, "..", "plugin")
