// One server per socket path, held for the server's lifetime. An abstract Unix socket is the lock:
// binding it is atomic, and the kernel frees it when the process dies, so a crash never leaves it stale.

import { Effect, Layer } from "effect"
import { InstanceLockFailed, ServerAlreadyRunning } from "./errors.ts"

// A hash, so a long socket path cannot push the name past the Unix socket length limit.
const lockName = (socket: string) => `\0agy-usage-${Bun.hash(socket).toString(16)}`

// Nothing ever connects; the socket only has to exist.
const ignoreData = (): void => {}

const isAddressInUse = (cause: unknown) => cause instanceof Error && "code" in cause && cause.code === "EADDRINUSE"

const lockFailure = (socket: string) => (cause: unknown) => {
  if (isAddressInUse(cause)) {
    return new ServerAlreadyRunning({ message: `another agy-usage server already serves ${socket}` })
  }
  return new InstanceLockFailed({ message: `could not take the lock for ${socket}: ${String(cause)}` })
}

const acquire = (socket: string) =>
  Effect.try({
    try: () => Bun.listen({ unix: lockName(socket), socket: { data: ignoreData } }),
    catch: lockFailure(socket),
  })

export const instanceLock = (socket: string) =>
  Layer.effectDiscard(Effect.acquireRelease(acquire(socket), (listener) => Effect.sync(() => listener.stop(true))))
