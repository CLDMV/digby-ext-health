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

Health asks every part of Digby what is wrong, every 10 seconds, and keeps what it is told. A caller who may see it gets the list of findings, how the check itself stands (which parts could be read), and can start a round at once. A finding can be acknowledged, and a deployment problem can be closed. The page "What needs attention" shows all of it, and there a finding can be acknowledged and a deployment problem closed. Nothing is sent to anyone.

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

| id | what it does | who may |
|---|---|---|
| `health.list` | the findings: what is open, and what ended in the last 7 days (`days`, at most 90), filtered by `codes` or `ids`; each with what the caller may do with it (`may`) | `digby.health.view` |
| `health.checks` | when the last round ended, how each part stands, how many stored findings can't be read, what health itself can't do at the moment, such as saving (`failing`), whether the check has stopped (`stopped`), how long a page that hears nothing waits before asking again (`again`, milliseconds), and how many open findings are `risk` or worse (`open`) | `digby.health.view` |
| `health.run` | runs a round now and answers like `health.checks` | `digby.health.view` |

A finding also takes two actions, through `records.apply` with `op: "intent"`: `acknowledge` (`reason`, `until`, `weight`) and `close`.

## What is stored

**What is kept.** One record for every occurrence: what kind of fault it is, which thing it is about, how serious it counts and since when, when it ended, the reason and values the part gave, and what people did with it. A restart goes on where it was: what was open stays the same occurrence.

**After 90 days.** What ended more than 90 days ago is removed. Before that, its subject, reason, values, link and the notes of people are emptied, because rummage keeps an older version of a removed record. The kind of fault and its times stay in the database.

**Acknowledge** says "I know about this" with a reason, until a date at most 30 days ahead. It stops counting when that date passes, the finding becomes worse or an address joins it that it doesn't cover. Saying `until: null` takes it back. `weight` says how serious the finding was when the person saw it (`note`, `risk` or `outage`): if it is worse by the time the server hears of it, only what they saw is acknowledged, and it stays open. Without `weight` it is what counts at that moment. `addresses` are those the person was shown (at most 500 texts of at most 200 characters); without them those `health.list` shows for the finding count. A deployment problem can't be acknowledged, only closed. It needs `digby.health.view` and `digby.health.acknowledge`.

**Close** is for a deployment problem only, which doesn't end by itself. Only an administrator can do it, and an AI connection can't. The next round ends it, and it opens again only if it is raised anew.

**What health can't notice.** If health itself stops altogether, nothing inside Digby says so. That is noticed only from outside.

## Contributes

Views (with target slots), settings, action types, source types.

## Settings

`manifest.settings` — id, type, default, what it controls.

## Notes / gotchas

Anything non-obvious.

## How findings are remembered

**Who decides.** Each part of Digby says what is wrong with its own work, how serious it is and why. Health never decides that something is broken. It asks every part, remembers since when something has been wrong, and works out which findings are only consequences of others.

**What an occurrence is.** One thing that is wrong, from the time it starts until it is over. It is known by its code (what kind of thing) and its subject (which one). Health keeps two weights for it: what the part says now, and what counts. What counts goes up at once.

**Many strangers are one problem.** The DNS server reports every address it treats as a stranger. Health makes one finding of them all, known by the code `server.stranger` and the subject `strangers`, so that there is one row, one "I know about this" and one end. Its `values` are `count`, `addresses` (all of them), `shown` (the first 10) and `more` (how many `shown` leaves out). With one address there is also `address`, and `reason` is the server's; with more it is `several`. An entry that can't be used isn't counted, but it keeps the group from being over.

**Known means known for those shown.** An acknowledgement of a finding with `values.addresses` keeps `covers`: an IPv4 address as it is, an IPv6 address as its first 64 bits, because phones change the rest about daily, and a link-local one (`fe80::/10`) whole, because it stays the same on a device. It counts only while every address of the finding is covered. One that joins later and isn't covered makes the finding open again, and the row names it; once it has left for good the acknowledgement counts again, since nothing in it was changed. An IPv4 device that gets another address from the router counts as new. Some providers hand out another IPv6 network from time to time; then every known device asking from such an address counts as new. Devices with IPv6 are told apart by their network only, link-local addresses aside: a new device that asks over IPv6 alone, from a network that was already known, doesn't show as new; over IPv4 it does, if its address is one that isn't covered. A new device that gets the old IPv4 address of a known one stays quiet, because Digby knows addresses here and not devices.

**What comes back counts as new.** A finding that was over and comes back is a new one and counts as open, also before the day chosen: a listener that was repaired and fails again is news. The one exception is what can be meant that way, which today is the finding for strangers (`server.stranger`), as with a television that is left out on purpose. It starts with the acknowledgement of the one before it, if that one hasn't run out: the same reason, day, person, weight and `covers`. So it is still known until that day, if it isn't worse than the person saw and no address has joined it. Only the latest earlier one is looked at: taken back there, nothing is taken over. The day is never extended.

**Why something counts as over only after 10 minutes.** Things that are about to recover often fail again a moment later. So the weight that counts goes down only when the part has said less for 10 minutes without a break. If it comes back before that, it is the same occurrence. After two such steps down within 24 hours the wait becomes 6 hours, so something that goes on and off all day doesn't become a new occurrence every time. There are two exceptions. A problem with a deployment is over when an administrator closes it, not when it stops being listed. And what was open for a part that the app doesn't contain is over at once.

**What "not checked since" means.** Health couldn't read the part: it failed, took too long or answered something unreadable. What was open stays exactly as it was. It is never over because of that, and never worse. After 10 minutes the failure to read is a finding of its own. If the part answers and only one entry can't be used, that finding is still there: the 10 minutes until it is over start again once it is gone.

**Why a missing part isn't a broken one.** An app may be built without some parts. A part the app doesn't contain is "not installed", and whatever was open for it is over. A part that may be left out and isn't answering, where it can't be told whether it is in the app, is shown as not running; nothing about it changes and no finding is opened for it.

## The page

"What needs attention" shows how Digby stands. Running a check again isn't on it yet.

**The line at the top.** It says how many things need attention, or why that can't be told: the page is loading, the device can't reach Digby and has nothing saved, what is shown can't be confirmed, the check has stopped or hasn't run yet, a part didn't answer, or health itself can't read, save, clear up or announce. "Everything works." stands only when there is no other line, so it needs an answer from every part that is in the app. With nothing but acknowledged findings it says that there is nothing new.

**Below it** are what is open (the heaviest first, each consequence under its cause), the parts that couldn't be checked, what somebody already knows about, and what ended in the last 7 days. An ended finding has no weight any more, so it has no badge.

**What a person can do.** An open finding has "I know about this" for somebody with `digby.health.acknowledge`: a reason and a last day, seven days ahead at first and at most 30 days away. The day ends at midnight where the person is. An acknowledged one has "Count it as open again". A deployment problem has "It's sorted out" instead, for an administrator, and asks before it closes. Somebody who may not do these gets no button, and a finding that Digby hasn't stored yet says that the button comes once it has. The buttons follow `may` from `health.list`; the actions check the rights again.

**Gone, and still watched.** A finding isn't over as soon as its problem is gone. Until it is, its row says since when Digby hasn't seen it, in place of what to do. It still counts as open. A problem that comes back with an entry Digby can't use isn't gone: its row says what to do again, with what Digby last read.

**While the form is open** the page goes on updating and what was typed stays. The form says when its finding is over, or when the page can't see it any more, and then saves nothing; when it has got worse, and then Save asks first; when another address has joined, which Save won't cover; and when it has been acknowledged in the meantime. An acknowledgement covers only what the person was shown. If the finding is worse by the time it is saved, or an address has joined it since the form was opened, it stays open, and its row says that somebody knew about it before.

**Saved on the device first.** Without a connection an action waits on the device, and the finding stays where it is until the server has answered. A change the server doesn't take is said at its finding, also after the page has been left and opened again, until the next change to that finding, or the same one sent again, or a reload. A deployment problem that is being closed has no second "It's sorted out" meanwhile.

**Stored first.** What the device holds shows at once, also offline. The page asks the server when it opens, when it comes back to the foreground, when the connection returns, after "Try again", when the list and the check don't agree, and by itself after the time the server gave (30 seconds while something is missing or unconfirmed).

## Texts of the parts' findings

A part gives the words for its own findings, under its i18n prefix:

| key | what it says |
|---|---|
| `<prefix>.finding.<name>.page` | what is wrong, one or two plain sentences |
| `<prefix>.finding.<name>.page.<reason>` | the same for one `reason` |
| `<prefix>.finding.<name>.steps` | what to do; may be left out |
| `<prefix>.finding.<name>.steps.<reason>` | the same for one `reason` |

`<name>` is the code without the part and its dot, and the part's prefix is that part. The texts get the finding's `values` (lists joined with commas), `subject`, and `part`: the name of a part if the subject is one, else the subject. `health.source`, `app.deploy` and `app.degraded` have no extension of their own; their texts are in this package, under `health.finding.<code>`. In a jsonv file `page` and `"page.expired"` stand side by side. Without a text the page says which code was reported for which subject.
