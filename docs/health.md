# `health` extension

> Health — built on @cldmv/rummage.

| | |
|---|---|
| **id** | `health` |
| **node half** | `src/api/health/` → `ext.<app>.health.*` |
| **renderer half** | `src/view/health/` (composed; folder presence opts in) |
| **required** | no |
| **activation** | `onStartup` |
| **soft deps** | — |

## What it does

TODO: describe the user-facing behaviour and where it shows up in the shell.

## The sectional layout

Both halves are slothlet trees mounted at `ext.<app>.health` — the node tree on the
ext-host, the view tree on the renderer's composed instance. Sibling leaves reach each other
through `self`; other extensions reach you through `self.ext.<app>.<slug>.*` (permission-
gated); shared non-leaf code lives in `src/lib/` (directly importable, shared across
instances). Remember the EXTENT RULE: `self`/scoped bindings only dereference inside a call
that entered through the composed api — capture what a stored closure needs during
`activate()`/your render (`context.own` is your own composed node, handed to you).

## Public API

What `context.extensions.get("health")` returns. Document each method.

## Commands

`manifest.contributes.commands` — list each id + what it does.

## Contributes

Views (with target slots), settings, action types, source types.

## Settings

`manifest.settings` — id, type, default, what it controls.

## Notes / gotchas

Anything non-obvious.

## How findings are remembered

**Who decides.** Each part of Digby says what is wrong with its own work, how serious it is and why. Health never decides that something is broken. It asks every part, remembers since when something has been wrong, and works out which findings are only consequences of others.

**What an occurrence is.** One thing that is wrong, from the time it starts until it is over. It is known by its code (what kind of thing) and its subject (which one). Health keeps two weights for it: what the part says now, and what counts. What counts goes up at once.

**Why something counts as over only after 10 minutes.** Things that are about to recover often fail again a moment later. So the weight that counts goes down only when the part has said less for 10 minutes without a break. If it comes back before that, it is the same occurrence. After two such steps down within 24 hours the wait becomes 6 hours, so something that goes on and off all day doesn't become a new occurrence every time. There are two exceptions. A problem with a deployment is over when an administrator closes it, not when it stops being listed. And what was open for a part that the app doesn't contain is over at once.

**What "not checked since" means.** Health couldn't read the part: it failed, took too long or answered something unreadable. What was open stays exactly as it was. It is never over because of that, and never worse. After 10 minutes the failure to read is a finding of its own. If the part answers and only one entry can't be used, that finding is still there: the 10 minutes until it is over start again once it is gone.

**Why a missing part isn't a broken one.** An app may be built without some parts. A part the app doesn't contain is "not installed", and whatever was open for it is over. A part that may be left out and isn't answering, where it can't be told whether it is in the app, is shown as not running; nothing about it changes and no finding is opened for it.
