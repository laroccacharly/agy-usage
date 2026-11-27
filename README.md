# agy-usage

Your Google Antigravity quota in the Omarchy bar. A small server polls Google's own CLI (`agy -p /usage`) every 10 minutes and serves the result on a Unix socket; the `agy-usage` CLI and an Omarchy bar widget read it from there. It never calls a Google API itself.

## Requirements

- [Bun](https://bun.sh)
- [agy](https://antigravity.google), signed in with a Google account (an API key login has no account quota)
- [Omarchy](https://omarchy.org) and curl for the bar widget

## Installation

```sh
git clone https://github.com/laroccacharly/agy-usage
cd agy-usage
bun install
bun link
agy-usage service install   # the server, as a systemd user service
agy-usage plugin install    # the bar widget
agy-usage                   # print the quota
```
