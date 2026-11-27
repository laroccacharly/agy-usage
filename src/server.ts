import { Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { socketServer } from "effect-lib/portless"
import { UsageApi } from "./api.ts"
import type { ServerConfig } from "./config.ts"
import { instanceLock } from "./instance-lock.ts"
import { layer as storeLayer, UsageStore } from "./store.ts"

const handlers = (config: ServerConfig) =>
  HttpApiBuilder.group(
    UsageApi,
    "usage",
    Effect.fnUntraced(function* (handlers) {
      const store = yield* UsageStore
      return handlers.handleAll({
        usage: () => store.report,
        refresh: () => store.refreshIfDue(config.minRefreshGap),
      })
    })
  )

// A run at startup unless one ran recently, then one every pollEvery; forked so the socket answers meanwhile.
const poller = (config: ServerConfig) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const store = yield* UsageStore
      yield* store.refreshIfDue(config.minRunGap)
      return yield* store.refreshIfDue(config.pollEvery).pipe(Effect.delay(config.pollCheckEvery), Effect.forever)
    }).pipe(Effect.forkScoped)
  )

const routes = (config: ServerConfig) => HttpApiBuilder.layer(UsageApi).pipe(Layer.provide(handlers(config)))

const api = (config: ServerConfig) => HttpRouter.serve(routes(config), { disableLogger: true, disableListenLog: true }).pipe(Layer.provide(socketServer(config.socket)))

// The usage API on config.socket, polling agy in the background, for as long as the layer lives.
// The lock comes first, so a second server neither touches the first one's socket nor runs agy.
export const usageServer = (config: ServerConfig) =>
  poller(config).pipe(Layer.provideMerge(api(config)), Layer.provide(storeLayer(config)), Layer.provide(instanceLock(config.socket)))

export const serve = (config: ServerConfig) =>
  Effect.logInfo(`Serving agy usage on ${config.socket}, cached in ${config.cacheFile}`).pipe(Effect.andThen(Layer.launch(usageServer(config))))
