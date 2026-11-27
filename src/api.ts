// What the server answers on its Unix socket: shared by the server and the CLI.

import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { UsageReport } from "./usage.ts"

export class UsageApi extends HttpApi.make("agy-usage").add(
  HttpApiGroup.make("usage").add(
    // The cached report; never runs agy.
    HttpApiEndpoint.get("usage", "/usage", { success: UsageReport }),
    // Runs agy unless it ran less than a minute ago, then answers the report.
    HttpApiEndpoint.post("refresh", "/refresh", { success: UsageReport })
  )
) {}
