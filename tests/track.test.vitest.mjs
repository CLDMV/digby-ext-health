/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/track.test.vitest.mjs
 *	@Date: 2026-12-24T00:38:53-08:00 (1798101533)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T00:38:53-08:00 (1798101533)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, expect, it } from "vitest";
import { appFindings } from "../src/lib/app.mjs";
import { PARTS } from "../src/lib/parts.mjs";
import { createReader } from "../src/lib/read.mjs";
import { track } from "../src/lib/track.mjs";
import { finding, follow, iso, MINUTE, read, T0, unread } from "./helpers/track-fixtures.mjs";

const server = (...findings) => [read("server", findings)];
const ids = (list) => list.map((occurrence) => occurrence.id);
const held = (result) => result.open.map((occurrence) => occurrence.held.weight);
const sources = (result) => result.open.filter((occurrence) => occurrence.code === "health.source");
const own = (result) => result.open.find((occurrence) => occurrence.code === "server.listener");

function deepFreeze(value) {
	if (value && typeof value === "object") Object.values(value).forEach(deepFreeze);
	return Object.freeze(value);
}

describe("what health remembers", () => {
	it("row 10: gone for 9 minutes and back is the same occurrence, gone for 11 is over", () => {
		const run = follow();
		const first = run.step(0, server(finding()));
		expect(first.save).toEqual(["id-1"]);
		expect(first.open[0]).toEqual({
			id: "id-1",
			part: "server",
			code: "server.listener",
			subject: "10.0.10.11:53/udp",
			seen: { weight: "outage", since: iso(0) },
			held: { weight: "outage", since: iso(0) },
			below: { outage: null, risk: null, note: null },
			since: iso(0),
			ended: null,
			falls: [],
			reason: "taken",
			values: null,
			link: null,
			unchecked: null
		});
		const gone = run.step(1, server());
		expect(ids(gone.open), "gone for a moment").toEqual(["id-1"]);
		expect(gone.open[0].seen).toEqual({ weight: "none", since: iso(1) });
		const back = run.step(10, server(finding()));
		expect([ids(back.open), back.open[0].since, back.save], "back within the quiet time").toEqual([["id-1"], iso(0), []]);

		run.step(20, server());
		expect(ids(run.step(29, server()).open)).toEqual(["id-1"]);
		const over = run.step(31, server());
		expect([over.open, ids(over.ended), over.save]).toEqual([[], ["id-1"], ["id-1"]]);
		expect(over.ended[0].ended, "ended is the moment it went").toBe(iso(20));
		expect(over.ended[0].held).toEqual({ weight: "none", since: iso(31) });
		expect(ids(run.step(32, server(finding())).open)).toEqual(["id-2"]);

		const later = run.step(31 + 24 * 60 + 1, server(finding()));
		expect(later.ended, "over for more than a day").toEqual([]);
	});

	it("row 11: on and off every 15 minutes for a day makes three occurrences", () => {
		const run = follow();
		const seen = new Set();
		for (let minute = 0; minute < 24 * 60; minute++) {
			const on = Math.floor(minute / 15) % 2 === 0;
			for (const occurrence of run.step(minute, on ? server(finding()) : server()).open) seen.add(occurrence.id);
		}
		expect(seen.size, "three occurrences").toBe(3);
	});

	it("row 12: one-minute gaps all day are no steps down", () => {
		const run = follow();
		const seen = new Set();
		let last;
		for (let minute = 0; minute < 24 * 60; minute++) {
			last = run.step(minute, minute % 5 === 4 ? server() : server(finding()));
			expect(last.open[0].falls, "gaps counted").toEqual([]);
			seen.add(last.open[0].id);
		}
		expect(seen.size).toBe(1);
		// The last round of the day, at minute 1439, is already a gap.
		run.step(24 * 60, server());
		expect(run.step(24 * 60 + 8, server()).open.length, "10 minutes at the end").toBe(1);
		expect(run.step(24 * 60 + 9, server()).open).toEqual([]);
	});

	it("row 13: what counts goes up at once and down only after the quiet time", () => {
		const run = follow();
		const at = (minute, weight) => run.step(minute, server(finding({ weight })));
		expect(held(at(0, "risk"))).toEqual(["risk"]);
		expect(held(at(1, "outage")), "up at once").toEqual(["outage"]);
		expect(held(at(2, "risk")), "down at once").toEqual(["outage"]);
		expect(held(at(11, "risk"))).toEqual(["outage"]);
		const up = at(11.5, "outage");
		expect(up.open[0].held, "back up after 9 minutes: never moved").toEqual({ weight: "outage", since: iso(1) });
		expect(up.save).toEqual([]);
		at(12, "risk");
		expect(held(at(21.9, "risk"))).toEqual(["outage"]);
		const down = at(22, "risk");
		expect([down.open[0].held, down.open[0].falls, down.save]).toEqual([{ weight: "risk", since: iso(22) }, [iso(22)], ["id-1"]]);
		expect(down.open[0].seen).toEqual({ weight: "risk", since: iso(12) });
	});

	it("row 14: what counts goes down to the highest weight within the quiet time", () => {
		const run = follow();
		run.step(0, server(finding()));
		run.step(1, server(finding({ weight: "risk" })));
		run.step(5, server());
		const step = run.step(11, server());
		expect(held(step), "the highest weight within the quiet time").toEqual(["risk"]);
		expect(step.open[0].seen.weight).toBe("none");
		expect(run.step(14.9, server()).open.length).toBe(1);
		const over = run.step(15, server());
		expect([over.open, over.ended[0].ended, over.ended[0].falls]).toEqual([[], iso(5), [iso(11), iso(15)]]);
	});

	it("row 15: outage and risk in turn all day falls twice and then stays", () => {
		const run = follow();
		let falls = 0;
		let previous = "outage";
		let last;
		for (let minute = 0; minute < 24 * 60; minute++) {
			const weight = Math.floor(minute / 15) % 2 === 0 ? "outage" : "risk";
			last = run.step(minute, server(finding({ weight })));
			const now = last.open[0].held.weight;
			if (previous === "outage" && now === "risk") falls++;
			previous = now;
		}
		expect(falls, "falls twice").toBe(2);
		expect(held(last)).toEqual(["outage"]);
	});

	it("row 16: the earliest since is kept", () => {
		const run = follow();
		run.step(0, server(finding({ since: iso(-60) })));
		expect(run.step(1, server(finding({ since: iso(0) }))).open[0].since, "the earlier one stays").toBe(iso(-60));
		expect(run.step(2, server(finding({ since: iso(-120) }))).open[0].since).toBe(iso(-120));
		expect(run.step(3, server(finding({ since: null }))).open[0].since).toBe(iso(-120));
		const fresh = follow().step(5, server(finding({ since: null })));
		expect(fresh.open[0].since).toBe(iso(5));
		const ahead = follow().step(5, server(finding({ since: iso(60) })));
		expect(ahead.open[0].since).toBe(iso(5));
	});

	it("row 17: an unread part changes nothing and after 10 minutes is a finding itself", () => {
		const run = follow();
		const first = run.step(0, server(finding()));
		const before = first.open[0];
		run.step(1, [unread("server", "failed", "error")]);
		run.step(4, [unread("server", "failed", "slow")]);
		run.step(7, [unread("server", "failed", "shape")]);
		const nine = run.step(10, [unread("server", "failed", "shape")]);
		expect(nine.open, "an unread part changed something").toEqual([{ ...before, unchecked: iso(1) }]);
		expect([nine.parts.server.state, nine.parts.server.why]).toEqual(["failed", "shape"]);

		const eleven = run.step(12, [unread("server", "failed", "error")]);
		expect(
			sources(eleven).map((occurrence) => [occurrence.part, occurrence.subject, occurrence.held.weight, occurrence.since, occurrence.reason]),
			"health.source since the first failure"
		).toEqual([["health", "server", "risk", iso(1), "error"]]);
		expect(eleven.save).toEqual([sources(eleven)[0].id]);
		expect(eleven.parts).toEqual({ server: { state: "failed", since: iso(1), why: "error", bad: 0 } });
		const slow = run.step(13, [unread("server", "failed", "slow")]);
		expect(sources(slow).map((occurrence) => [occurrence.id, occurrence.since, occurrence.reason])).toEqual([[sources(eleven)[0].id, iso(1), "slow"]]);
		expect(slow.save).toEqual([]);
		expect(sources(run.step(30, [unread("server", "failed", "slow")])).length).toBe(1);

		const again = run.step(31, server(finding()));
		expect(own(again).unchecked, "read again").toBe(null);
		expect(again.parts.server).toEqual({ state: "read", since: null, why: null, bad: 0 });
		expect(sources(again)[0].seen.weight).toBe("none");
		expect(sources(run.step(32, [unread("server")])).map((occurrence) => occurrence.seen.weight), "one failure counts for an open one").toEqual(["risk"]);
		run.step(33, server(finding()));
		expect(sources(run.step(43, server(finding())))).toEqual([]);

		// One failed round every 9 minutes opens nothing, and keeps open what 10 minutes of failures opened.
		const flaky = (run, from) => {
			let last;
			for (let minute = from; minute <= from + 90; minute++) last = run.step(minute, (minute - from) % 9 === 0 ? [unread("server")] : server());
			return sources(last).length;
		};
		expect(flaky(follow(), 0), "single failures open nothing").toBe(0);
		const kept = follow();
		kept.step(0, [unread("server")]);
		expect(sources(kept.step(10, [unread("server")])).length).toBe(1);
		expect(flaky(kept, 11), "one failure every 9 minutes keeps it open").toBe(1);
		kept.step(102, server());
		expect(sources(kept.step(111, server())).length).toBe(1);
		expect(sources(kept.step(112, server()))).toEqual([]);
	});

	it("row 18: the quiet time doesn't finish anything while the part is unread", () => {
		const run = follow();
		run.step(0, server(finding()));
		run.step(1, server());
		run.step(9, [unread("server")]);
		const late = run.step(29, [unread("server")]);
		expect(own(late)?.held.weight, "ran out while unread").toBe("outage");
		const over = run.step(29.5, server());
		expect(own(over)).toBeUndefined();
		expect(over.ended.map((occurrence) => [occurrence.code, occurrence.ended])).toEqual([["server.listener", iso(1)]]);
	});

	it("row 19: a malformed entry keeps its occurrence, and one without a name keeps all of its part", async () => {
		const reader = (answer) =>
			createReader({
				parts: PARTS.slice(0, 1),
				call: () => answer.list,
				after: () => ({ done: new Promise(() => {}), cancel() {} }),
				installed: () => undefined
			});
		const other = finding({ subject: "10.0.10.12:53/udp" });
		const start = async () => {
			const answer = { list: [finding(), other] };
			const rounds = reader(answer);
			const run = follow();
			run.step(0, await rounds.round());
			return { answer, run, next: async (minute) => run.step(minute, await rounds.round()) };
		};

		const bad = await start();
		bad.answer.list = [finding({ weight: "nope" })];
		await bad.next(1);
		const later = await bad.next(15);
		expect(later.open.map((occurrence) => occurrence.subject), "a malformed entry ended it").toEqual([finding().subject]);
		expect([later.open[0].held.weight, later.open[0].seen.weight, later.parts.server.bad]).toEqual(["outage", "outage", 1]);
		expect(later.ended.map((occurrence) => occurrence.subject)).toEqual([other.subject]);

		const nameless = await start();
		nameless.answer.list = [{ weight: "risk" }];
		await nameless.next(1);
		const kept = await nameless.next(15);
		expect(kept.open.length, "an entry without a code").toBe(2);
		expect(kept.open.map((occurrence) => occurrence.seen.weight)).toEqual(["outage", "outage"]);
		nameless.answer.list = [{ weight: "risk" }, finding({ weight: "risk" }), finding({ subject: "new" })];
		const mixed = await nameless.next(16);
		expect(mixed.open.map((occurrence) => occurrence.seen.weight)).toEqual(["risk", "outage", "outage"]);

		// Gone, then there but malformed, then gone: the time while it was there doesn't count as gone.
		const between = await start();
		between.answer.list = [other];
		await between.next(1);
		between.answer.list = [other, finding({ weight: "nope" })];
		await between.next(2);
		await between.next(30);
		between.answer.list = [other];
		expect((await between.next(31)).open.length, "a malformed entry counted as gone").toBe(2);
		expect((await between.next(40)).open.length).toBe(2);
		const over = await between.next(41);
		expect([over.open.map((occurrence) => occurrence.subject), over.ended[0].ended]).toEqual([[other.subject], iso(31)]);
	});

	it("row 20: a part that isn't in the app ends its findings at once, a missing one ends nothing", () => {
		const transfer = finding({ code: "transfer.expired", subject: "example.com" });
		const gone = follow();
		gone.step(0, [read("transfer", [transfer])]);
		const absent = gone.step(1, [unread("transfer", "absent")]);
		expect(absent.open, "absent is over at once").toEqual([]);
		expect([absent.ended[0].ended, absent.ended[0].held.weight, absent.save]).toEqual([iso(1), "none", ["id-1"]]);

		const run = follow();
		run.step(0, [read("transfer", [transfer])]);
		run.step(1, [unread("transfer", "missing")]);
		const later = run.step(61, [unread("transfer", "missing")]);
		expect(later.open.map((occurrence) => [occurrence.code, occurrence.held.weight, occurrence.unchecked]), "missing ends nothing").toEqual([
			["transfer.expired", "outage", iso(1)]
		]);
		expect(sources(later), "missing gives no health.source").toEqual([]);

		const failed = follow();
		failed.step(0, [unread("transfer")]);
		expect(sources(failed.step(10, [unread("transfer")])).length).toBe(1);
		expect(sources(failed.step(11, [unread("transfer", "missing")])).length).toBe(1);
		expect(failed.step(12, [unread("transfer", "absent")]).open).toEqual([]);
	});

	it("row 21: a deployment problem is over only when an administrator closes it", () => {
		const raised = [{ id: "a1", kind: "deploy-rollback-refused", reason: "refused", at: iso(0) }];
		const app = (list) => [appFindings({ raised: list, degraded: null, failed: [] })];
		const run = follow();
		run.step(0, app(raised));
		run.step(1, app([]));
		const day = run.step(24 * 60 + 1, app([]));
		expect(held(day), "app.deploy ended because it was missing").toEqual(["risk"]);
		const closed = run.step(24 * 60 + 2, app([]), ["a1"]);
		expect([closed.open, closed.ended.map((occurrence) => occurrence.subject)]).toEqual([[], ["a1"]]);

		const still = follow();
		still.step(0, app(raised));
		expect(still.step(1, app(raised), ["a1"]).open).toEqual([]);
		expect(still.step(2, app(raised), ["a1"]).open, "not opened again").toEqual([]);
		const unreadable = follow();
		unreadable.step(0, app(raised));
		expect(unreadable.step(1, [unread("app")], ["a1"]).open).toEqual([]);
	});

	it("row 23: a clock that is put back only makes things last longer", () => {
		const run = follow();
		run.step(0, server(finding()));
		run.step(10, server());
		run.step(15, server());
		const back = run.step(-45, server());
		expect(back.open.map((occurrence) => [occurrence.held.weight, occurrence.ended]), "the clock went back").toEqual([["outage", null]]);
		expect(run.step(75, server()).open).toEqual([]);

		const forward = follow();
		forward.step(0, server(finding()));
		forward.step(1, server());
		expect(forward.step(61, server()).open).toEqual([]);

		// The clock goes back between two occurrences: the next one still takes over every fall.
		const again = follow();
		again.step(700, server(finding()));
		again.step(710, server());
		again.step(720, server());
		again.step(660, server(finding()));
		again.step(661, server());
		again.step(671, server());
		again.step(672, server(finding()));
		again.step(673, server());
		expect(again.step(690, server()).open.length, "both falls are taken over").toBe(1);
	});

	it("row 24: save names only what opened, changed what counts or ended", () => {
		const other = finding({ subject: "10.0.10.12:53/udp" });
		const run = follow();
		expect(run.step(0, server(finding(), other)).save).toEqual(["id-1", "id-2"]);
		const saved = [];
		for (let round = 1; round <= 1000; round++) saved.push(...run.step(round / 6, server(finding(), other)).save);
		expect(saved, "save without a change").toEqual([]);
		expect(run.step(200, server(finding({ values: { port: 5353 } }), other)).save).toEqual([]);
		expect(run.step(201, [unread("server")]).save).toEqual([]);
		const third = finding({ subject: "10.0.10.13:53/udp" });
		expect(run.step(202, server(finding(), other, third)).save).toEqual(["id-3"]);
		expect(run.step(203, server(finding({ weight: "risk" }), other, third)).save).toEqual([]);
		expect(run.step(214, server(finding({ weight: "risk" }), other, third)).save).toEqual(["id-1"]);
		expect(run.step(215, server(other, third)).save).toEqual([]);
		expect(run.step(226, server(other, third)).save).toEqual(["id-1"]);
	});

	it("row 25: what is given is never changed", () => {
		const run = follow();
		run.step(0, server(finding(), finding({ subject: "b" })));
		run.step(1, server(finding()));
		const previous = deepFreeze(run.step(12, server(finding())));
		expect(previous.ended.length).toBe(1);
		const text = JSON.stringify(previous);
		const attempt = (before, round) => {
			try {
				return track(before, deepFreeze(round), { now: T0 + 13 * MINUTE, id: run.id, resolved: deepFreeze([]) });
			} catch (error) {
				return String(error);
			}
		};
		for (const round of [server(), server(finding({ weight: "risk" })), [unread("server")], [unread("server", "absent")]]) {
			expect(typeof attempt(previous, round), "previous was changed").toBe("object");
		}
		expect(JSON.stringify(previous)).toBe(text);
		expect(attempt(null, server(finding())).open.length).toBe(1);
		const stored = deepFreeze({ open: previous.open, ended: previous.ended });
		expect(attempt(stored, server()).open.length).toBe(1);
		expect(JSON.stringify(previous)).toBe(text);
	});

	it("row 26: stored open ones stay when their part is failed in the first round", () => {
		const run = follow();
		const first = run.step(0, server(finding(), finding({ subject: "b" })));
		const stored = JSON.parse(JSON.stringify({ open: first.open, ended: [] }));
		const next = follow(stored).step(60, [unread("server")]);
		expect([ids(next.open), next.ended], "stored ones were dropped").toEqual([ids(first.open), []]);
		expect(held(next)).toEqual(["outage", "outage"]);
		expect(next.save).toEqual([]);

		const bare = { open: stored.open.map(({ seen, part, ...rest }) => rest), ended: [] };
		for (const before of [stored, bare]) {
			const restarted = follow(before).step(60, [unread("server")]);
			expect(
				restarted.open.map((occurrence) => occurrence.seen),
				"a stored seen keeps its old time"
			).toEqual([
				{ weight: "outage", since: iso(60) },
				{ weight: "outage", since: iso(60) }
			]);
			expect(
				restarted.open.map((occurrence) => [occurrence.part, occurrence.unchecked]),
				"the part comes from the code"
			).toEqual([
				["server", iso(60)],
				["server", iso(60)]
			]);
		}
	});

	it("row 26a: a stored below is worth nothing after a restart", () => {
		const run = follow();
		run.step(0, server(finding()));
		run.step(1, server(finding({ weight: "risk" })));
		run.step(5, server());
		const saved = run.step(11, server());
		expect(saved.save).toEqual(["id-1"]);
		const stored = JSON.parse(JSON.stringify({ open: saved.open, ended: [] }));
		expect(stored.open[0].below.risk).toBe(iso(5));
		expect(run.step(12, server(finding({ weight: "risk" }))).save).toEqual([]);

		const restarted = follow(stored);
		const day = 2 * 24 * 60;
		const first = restarted.step(day, server());
		expect(held(first), "the stored below was used").toEqual(["risk"]);
		expect(held(restarted.step(day + 9, server()))).toEqual(["risk"]);
		const over = restarted.step(day + 10, server());
		expect([over.open, over.ended[0].ended]).toEqual([[], iso(day)]);
	});
});
