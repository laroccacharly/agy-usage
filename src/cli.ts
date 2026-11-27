import { Console, Effect } from "effect"
import { Command, Flag } from "effect/cli"
import { pluginCommand } from "effect-lib/omarchy-plugin"
import { serviceCommand } from "effect-lib/systemd"
import { usageClient } from "./client.ts"
import { defaultServerConfig } from "./config.ts"
import { cliScript, pluginRoot, socketPath } from "./paths.ts"
import { serve } from "./server.ts"
import { formatReport } from "./table.ts"

const refresh = Flag.Boolean("refresh").pipe(Flag.withDefault(false), Flag.withAlias("r"), Flag.withDescription("Ask the server to run agy now (at most once a minute)"))

const reportFrom = (client: ReturnType<typeof usageClient>, refresh: boolean) => {
  if (refresh) {
    return client.refresh
  }
  return client.usage
}

const printUsage = Effect.fnUntraced(function* printUsage(options: { readonly refresh: boolean }) {
  const report = yield* reportFrom(usageClient(socketPath()), options.refresh)
  yield* Console.log(formatReport(report, Date.now()))
})

const serveCommand = Command.make("serve", {}, () => serve(defaultServerConfig())).pipe(
  Command.withDescription("Poll `agy -p /usage` and serve the quota on a Unix socket; run it with `service install`")
)

// The user manager's PATH rarely holds agy (e.g. a mise install), so the unit gets the PATH of the shell that installs it.
const service = serviceCommand({
  name: "agy-usage",
  description: "agy-usage: Google Antigravity quota for the Omarchy bar",
  script: cliScript,
  args: ["serve"],
  restart: "on-failure",
  environment: { PATH: process.env["PATH"] ?? "/usr/bin" },
})

export const agyUsageCommand = Command.make("agy-usage", { refresh }, printUsage).pipe(
  Command.withDescription("Show the Google Antigravity quota the agy-usage server last read"),
  Command.withSubcommands([serveCommand, service, pluginCommand({ root: pluginRoot })])
)
