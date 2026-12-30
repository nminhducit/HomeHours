![HomeHours](docs/banner.svg)

# HomeHours

**English** · [Tiếng Việt](README.vi.md)

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-0a84ff.svg)](LICENSE)
[![Platform: Windows 10/11](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-444.svg)](#install)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-34c759.svg)](CONTRIBUTING.md)

Parental controls for Windows 10 / 11 that parents run entirely from **Telegram**. Free, no ads, and **every log stays in your own Cloudflare account** - there is no vendor in the middle.

One ~170 KB program on the child's PC, one Cloudflare Worker on your own free account. **Each family self-hosts, so each family owns its data.**

> **Status - early.** The automated tests (agent + server) pass, and the pieces run end to end on Windows 10, but HomeHours has **not** been proven on a real child's PC yet. Run the [Verify](#verify-after-installing) steps before you rely on it.

## What parents can do

Send the bot a command, or tap its **Manage** button to open the web page:

| You do | What happens |
|---|---|
| Send `/add 30` | The PC opens for 30 more minutes, not counted against play time |
| Send `/lock` | The PC locks for the rest of the day; open work is left untouched |
| Send `/unlock` | The PC goes back to its normal schedule |
| Send `/menu`, `/today` or `/week` | What your child is doing now, the day, the week - right in Telegram |
| **Manage → Schedule** | Study and play hours for each weekday, or for one date |
| **Manage → Web & apps** | Blocks sites and apps, and picks the sites that open during study time |
| **Manage → Today → Message your child** | Shows your words on the child's screen |

Every change to the rules can be undone. `/help` lists all commands, `/invite` adds a co-parent. The bot also understands everyday sentences, but only in Vietnamese - see the [Vietnamese README](README.vi.md).

The bot messages you on its own when the child first opens the PC each day, asks for more time, runs unknown software, tries a blocked site or a VPN, when someone tampers, or when the PC goes silent. A **short summary every evening**, and the **full week on Sunday at 20:00**.

## How it works

```
Telegram bot + web page  ⇄  Cloudflare Worker + D1  ⇄  HomeHours.exe on the child's PC
```

Everything fits inside free tiers. The [design doc](docs/DESIGN.md) has the full flow and the reason behind each choice.

## Install

### 1. Create the bot - once, about 10 minutes

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account (no card), a Telegram bot, and on the PC you do this from the free [Build Tools for Visual Studio](https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022) with **.NET desktop build tools** ticked. They turn the source code into `HomeHours.exe` (a large download, once, on top of the 10 minutes).

1. In Telegram, send `/newbot` to [@BotFather](https://t.me/BotFather); keep the **token**.
2. In the `server` folder, double-click **`setup.cmd`**. It installs Node.js if missing, then walks you through signing in to Cloudflare, pasting the token and switching on [automatic updates](#updates).
3. Tap the link it prints, on your phone. Done.

### 2. Install on the child's PC - about 2 minutes each

1. Send the bot `/pair`; it returns a short address.
2. On the child's PC, open it, download and run **HomeHours.exe**.
3. Pick the child's account and click **Install**.

If the child uses an administrator account, HomeHours creates a separate administrator for the parent and turns the child's into a standard account - files and apps are kept. Windows warns "unknown publisher" (this free tool is not code-signed): click **More info → Run anyway**.

## Verify after installing

In the child's account:

| Do | You should see |
|---|---|
| Sign in | The bot says "just opened the PC"; the PC shows "on" in the web page |
| Open `bet365.com` | Blocked; the parent gets an alert |
| Send `/lock` | The lock screen appears within about 15 seconds |
| Child picks *15 min* and a reason, parent taps *Give 15 min* | The PC unlocks |
| Run an `.exe` downloaded from the web | Closed; the parent is asked to allow it |
| Add and connect a VPN in Windows Settings | It cannot connect |

## Keeping the child from getting around it

HomeHours blocks VPNs, proxies, other browsers, incognito windows, clock changes, killing its process, and Safe Mode. Web filtering is enforced **system-wide via DNS**, so in-app browsers (Telegram, Discord...) and virtual machines are covered too, not just Chrome/Edge. The agent runs as a locked Windows service: a standard account - and even a casual administrator - cannot stop or remove it; only the parent's **uninstall key** can.

No software can stop someone holding the PC from booting a USB stick or reinstalling Windows. Two things only a parent does, once:

1. **Set a BIOS password** and disable USB boot.
2. **Keep the administrator password secret.** If anyone uses it, the bot tells you.

If the PC is tampered with it goes silent, and the bot alerts you within about 10 minutes.

## What the child sees

HomeHours runs discreetly: no tray icon, no persistent window. The child only sees the lock screen (why the PC is locked, when it opens again, and a way to ask for more time and read the answer), your messages, and small neutral notes: time is almost up, an app was closed, the browser has to be reopened. These never name the software or mention monitoring.

It is **not** hidden from the system: it stays in Task Manager, the uninstall list and antivirus, under the name HomeHours. It does **not** take screenshots or log keystrokes.

- **Recorded:** app names, Chrome/Edge page titles, times - kept 180 days in *your* Cloudflare account.
- **Not recorded:** keystrokes, screenshots, message contents, other apps' window titles.

You decide whether to tell your child the PC is supervised - HomeHours leaves that to you.

## Updates

With automatic updates on, your server looks for a new version every hour and installs it itself: the bot, the web page, and the program on the child's PC. The bot tells you each time. Schedules, logs and connected PCs stay as they are.

- **On:** `setup.cmd` asks, and helps you create a Cloudflare key for it. The key stays in your own Cloudflare account and can only change Workers there.
- **Off:** press K when `setup.cmd` asks. The bot then sends you a link to each new version, and you run `setup.cmd` from it. To switch updates off later, delete the key named HomeHours in Cloudflare, under Account API tokens.

Your server fetches new versions itself, nobody can push one to it. Each is public on GitHub, the same for everyone, and signed; your server refuses any other file. Looking for one sends nothing about your family. Still, automatic updates mean trusting future versions the way you trust this one, so the choice is yours.

## Uninstall

Run `HomeHours.exe` again, or remove it from **Settings → Apps**. It needs administrator rights and the **uninstall key** the bot sent when the PC was connected (also shown in the web page under Settings). Uninstalling puts the VPN service and browser settings back to how they were, and sets DNS to automatic.

## For developers

```
agent/     HomeHours.exe - C# (.NET Framework), nothing to install on the child's PC
server/    Cloudflare Worker - bot, web page, reports; D1 schema in server/schema.sql
docs/      design doc
```

```powershell
.\agent\build.ps1 -Test   # build the agent and run its tests
.\agent\build.ps1         # build HomeHours.exe
cd server; npm test       # server tests
```

Building the agent needs the free [Build Tools for Visual Studio](https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022). After a change, raise `Version` in `agent/src/Program.cs` and run `node deploy.mjs` in `server`: that updates your own family. [CONTRIBUTING.md](CONTRIBUTING.md#releasing) says how a version reaches every family.

Contributions are welcome - please read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright © 2027 [@nminhducit](https://github.com/nminhducit)

HomeHours is free software under the **GNU AGPL-3.0** - see [LICENSE](LICENSE). You may use, study, modify and share it. If you modify it and run it as a service for others, you must publish your modified source and keep this attribution.
