import { Schema } from "effect"
import { CliError } from "effect/cli"

// Each failure carries a message, so the server can hand it as-is to the CLI and the plugin.
const failure = { message: Schema.String }

export class AgyNotInstalled extends Schema.TaggedError<AgyNotInstalled, { readonly brand: unique symbol }>()("AgyNotInstalled", failure) {}

// `agy -p /usage` exits with 2 when there is no Google account login, e.g. with a GEMINI_API_KEY.
export class AgyNotSignedIn extends Schema.TaggedError<AgyNotSignedIn, { readonly brand: unique symbol }>()("AgyNotSignedIn", failure) {}

export class AgyUsageTimedOut extends Schema.TaggedError<AgyUsageTimedOut, { readonly brand: unique symbol }>()("AgyUsageTimedOut", failure) {}

export class AgyUsageUnparsable extends Schema.TaggedError<AgyUsageUnparsable, { readonly brand: unique symbol }>()("AgyUsageUnparsable", failure) {}

// Any other non-zero exit, or a spawn failure other than a missing binary.
export class AgyUsageFailed extends Schema.TaggedError<AgyUsageFailed, { readonly brand: unique symbol }>()("AgyUsageFailed", failure) {}

export const UsageError = Schema.Union([AgyNotInstalled, AgyNotSignedIn, AgyUsageTimedOut, AgyUsageUnparsable, AgyUsageFailed])
export type UsageError = typeof UsageError.Type

export class ServerAlreadyRunning extends Schema.TaggedError<ServerAlreadyRunning, { readonly brand: unique symbol }>()("ServerAlreadyRunning", failure) {
  get [CliError.userMessage]() {
    return this.message
  }
}

export class InstanceLockFailed extends Schema.TaggedError<InstanceLockFailed, { readonly brand: unique symbol }>()("InstanceLockFailed", failure) {
  get [CliError.userMessage]() {
    return this.message
  }
}

export class ServerNotRunning extends Schema.TaggedError<ServerNotRunning, { readonly brand: unique symbol }>()("ServerNotRunning", failure) {
  get [CliError.userMessage]() {
    return this.message
  }
}

export class ServerAnswerUnreadable extends Schema.TaggedError<ServerAnswerUnreadable, { readonly brand: unique symbol }>()("ServerAnswerUnreadable", failure) {
  get [CliError.userMessage]() {
    return this.message
  }
}
