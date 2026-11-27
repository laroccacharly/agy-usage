import { Duration } from "effect"
import { agyBin, cachePath, socketPath } from "./paths.ts"

export interface ServerConfig {
  readonly socket: string
  readonly cacheFile: string
  readonly agyBin: string
  // An agy run that takes longer is killed and reported as timed out.
  readonly timeout: Duration.Duration
  // agy runs on its own this long after the previous run.
  readonly pollEvery: Duration.Duration
  // How often the poller checks whether a run is due.
  readonly pollCheckEvery: Duration.Duration
  // The floor between runs at startup, so a restart loop does not hammer agy.
  readonly minRunGap: Duration.Duration
  // The floor between a run and a manual refresh.
  readonly minRefreshGap: Duration.Duration
}

export const defaultServerConfig = (): ServerConfig => ({
  socket: socketPath(),
  cacheFile: cachePath(),
  agyBin: agyBin(),
  timeout: Duration.seconds(60),
  pollEvery: Duration.minutes(10),
  pollCheckEvery: Duration.minutes(1),
  minRunGap: Duration.minutes(5),
  minRefreshGap: Duration.minutes(1),
})
