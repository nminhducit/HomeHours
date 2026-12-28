# Contributing to HomeHours

Thanks for your interest! HomeHours is a free, transparent parental-control tool, and contributions that keep it that way are very welcome.

## Ground rules

HomeHours is deliberately **not** stalkerware. We do not accept features for covert surveillance - hidden camera or screenshot capture, keylogging, reading message contents, hiding the software from Task Manager or antivirus, or any vendor backdoor into families' data. The tool stays discoverable, and every family's data stays in that family's own Cloudflare account.

- Child-facing text stays neutral and never shames the child.
- Code comments in English; user-facing text in Vietnamese and English.
- Small, focused changes with a clear "why" are much easier to merge.

## Project layout

```
agent/     HomeHours.exe - C# (.NET Framework), Windows service + companion; tests in agent/tests
server/    Cloudflare Worker - Telegram bot, web page, reports; D1 schema in server/schema.sql; tests in server/tests
docs/      design doc (docs/DESIGN.md)
```

## Dev setup

**Server** (any OS):

```bash
cd server
npm install
npm test            # run the test suite
npx wrangler dev    # run locally
```

**Agent** (Windows only) - needs the free [Build Tools for Visual Studio](https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022):

```powershell
.\agent\build.ps1 -Test   # build and run the agent tests
```

## Before you open a pull request

- Add or update tests for the behaviour you change (`server/tests`, `agent/tests`).
- Run both test suites and make sure they pass.
- Describe the change and the reason for it.

## Releasing

A push to `main` changes nothing for families. A release does:

1. Raise `Version` in `agent/src/Program.cs`, and describe the version for parents in `CHANGELOG.md`.
2. Run `node deploy.mjs` in `server` and use the version in your own family first. A release reaches everyone within about an hour, and a faulty one can only be followed by a newer one.
3. Commit, push, and run `node release.mjs` in `server`. It runs all tests, builds, signs and publishes.

The first run creates the signing key, `.homehours\release.key` in your user folder. Keep a second copy somewhere safe and never commit it: without it families accept no new version, and whoever has it can send them one.

`server/schema.sql` runs again with every update, on the data families already have, so only add to it. If you run your own modified HomeHours, skip the update key in `setup.cmd`, otherwise the next release replaces your changes.

## Good places to start

- **Wording and translations** - bot text in `server/src/i18n.js`, web page text in `server/public/app.js`, text on the child's PC in `agent/src/Text.cs`. The Vietnamese sentences the bot understands are in `server/src/language.js`.
- **New bot commands** - `server/src/bot.js`.
- **Bypass / browser / VPN signatures** - `agent/src/ProgramJudge.cs` and `agent/src/BrowserPolicy.cs`.
- **Reports** - `server/src/report.js`.

By contributing, you agree that your work is licensed under the project's **GNU AGPL-3.0**.
