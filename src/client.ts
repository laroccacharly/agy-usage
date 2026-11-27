// Asks the running server over its Unix socket.

import { Effect, type Schema } from "effect"
import { FetchHttpClient, type HttpClientError } from "effect/http"
import { HttpApiClient } from "effect/http-api"
import { UsageApi } from "./api.ts"
import { ServerAnswerUnreadable, ServerNotRunning } from "./errors.ts"

// Bun's fetch, connecting to the Unix socket whatever the URL's host.
const overSocket = (socket: string): typeof globalThis.fetch =>
  Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => await fetch(input, { ...init, unix: socket }), { preconnect: fetch.preconnect })

export const usageClient = (socket: string) => {
  const call = <A>(use: (client: HttpApiClient.ForApi<typeof UsageApi>) => Effect.Effect<A, HttpClientError.HttpClientError | Schema.SchemaError>) =>
    HttpApiClient.make(UsageApi, { baseUrl: "http://agy-usage" }).pipe(
      Effect.flatMap(use),
      Effect.catchTags({
        HttpClientError: () => Effect.fail(new ServerNotRunning({ message: `agy-usage is not serving on ${socket}; set it up with \`agy-usage service install\`, or start an installed one with \`systemctl --user start agy-usage\`` })),
        SchemaError: (error) => Effect.fail(new ServerAnswerUnreadable({ message: `agy-usage gave an unreadable answer: ${error.message}` })),
      }),
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, overSocket(socket))
    )

  return {
    usage: call((client) => client.usage.usage()),
    refresh: call((client) => client.usage.refresh()),
  }
}
