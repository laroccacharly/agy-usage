#!/usr/bin/env bun
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect } from "effect"
import { Command } from "effect/cli"
import { agyUsageCommand } from "./cli.ts"

Command.run(agyUsageCommand, { version: "0.1.0" }).pipe(Effect.provide(BunServices.layer), BunRuntime.runMain)
