/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/read.test.vitest.mjs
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
import { PARTS } from "../src/lib/parts.mjs";
import { createReader } from "../src/lib/read.mjs";

const good = (subject = "s0") => ({ code: "server.listener", subject, weight: "risk", since: "2026-12-24T14:05:00Z" });

/** Lets every settled promise run, without a wait on the clock. */
async function settle() {
	await new Promise((resolve) => setImmediate(resolve));
	await new Promise((resolve) => setImmediate(resolve));
}

/** A reader whose time limits are gates opened by hand. */
function harness({ parts, call, installed = () => undefined }) {
	const timers = [];
	const after = (ms) => {
		let open;
		const done = new Promise((resolve) => (open = resolve));
		const timer = { ms, done, open, cancelled: 0, cancel: () => void timer.cancelled++ };
		timers.push(timer);
		return timer;
	};
	const reader = createReader({ parts, call, after, installed });
	/** One round in which whatever hasn't answered runs out of time. */
	const round = async () => {
		const result = reader.round();
		await settle();
		timers.forEach((timer) => timer.open());
		return result;
	};
	return { reader, timers, round };
}

const result = (part, state, why = null, findings = [], more = {}) => ({ part, state, findings, bad: 0, unnamed: false, why, broken: [], ...more });

/** A leaf that answers when the test says so. */
function hanging() {
	let answer;
	let fail;
	const promise = new Promise((resolve, reject) => {
		answer = resolve;
		fail = reject;
	});
	return { promise, answer, fail };
}

const two = PARTS.filter((part) => part.name === "server" || part.name === "zones");

describe("one round over the parts", () => {
	it("row 5: a part that throws, rejects or answers no list fails alone", async () => {
		expect(PARTS.map((part) => [part.name, part.owner, part.path, part.always])).toEqual(
			["server", "resolver", "zones", "views", "transfer", "networks", "machines"].map((name, index) => [
				name,
				`@cldmv/digby-ext-${name}`,
				`${name}.findings`,
				index < 4
			])
		);
		expect(Object.isFrozen(PARTS) && PARTS.every(Object.isFrozen)).toBe(true);

		const answers = {
			"server.findings": () => [good()],
			"resolver.findings": () => {
				throw null;
			},
			"zones.findings": () => Promise.reject(Object.freeze({ code: "nope" })),
			"views.findings": () => null,
			"transfer.findings": () => Promise.resolve("text"),
			"networks.findings": () => [],
			"machines.findings": () => Promise.resolve([])
		};
		const called = [];
		const { reader, timers } = harness({
			parts: PARTS,
			call: (owner, path) => {
				called.push([owner, path]);
				return answers[path]();
			}
		});
		const pending = reader.round().catch((error) => ({ ended: String(error) }));
		expect(called, "all asked at once").toEqual(PARTS.map((part) => [part.owner, part.path]));
		expect(await pending, "one failure ends the round").toEqual([
			result("server", "read", null, [good()]),
			result("resolver", "failed", "error"),
			result("zones", "failed", "error"),
			result("views", "failed", "shape"),
			result("transfer", "failed", "shape"),
			result("networks", "read"),
			result("machines", "read")
		]);
		expect(timers.map((timer) => [timer.ms, timer.cancelled])).toEqual(PARTS.map(() => [2000, 1]));
	});

	it("row 6: a part that hasn't answered is not asked again, and its late answer is thrown away", async () => {
		const first = hanging();
		let asked = 0;
		const { round } = harness({
			parts: two,
			call: (owner, path) => {
				if (path !== "server.findings") return [];
				asked++;
				return asked === 1 ? first.promise : [good("new")];
			}
		});
		const slow = [result("server", "failed", "slow"), result("zones", "read")];
		expect(await round()).toEqual(slow);
		expect(await round(), "asked while still waiting").toEqual(slow);
		expect(asked).toBe(1);
		first.answer([good("old")]);
		await settle();
		const third = await round();
		expect(third[0].findings, "the late answer was taken").toEqual([good("new")]);
		expect(asked).toBe(2);
	});

	it("row 7: a part that fails after its time leaves no unhandled rejection", async () => {
		const unhandled = [];
		const seen = (error) => unhandled.push(String(error?.message ?? error));
		process.on("unhandledRejection", seen);
		try {
			const first = hanging();
			let asked = 0;
			const { round } = harness({ parts: two.slice(0, 1), call: () => (asked++ ? [] : first.promise) });
			expect(await round()).toEqual([result("server", "failed", "slow")]);
			first.fail(new Error("too late"));
			await settle();
			expect(unhandled, "unhandled rejection").toEqual([]);
			expect(await round()).toEqual([result("server", "read")]);
		} finally {
			process.off("unhandledRejection", seen);
		}
	});

	it("row 8: what a missing leaf means depends on whether the extension is installed", async () => {
		const stateOf = async (installed, always, thrown) => {
			const part = { name: "transfer", owner: "@cldmv/digby-ext-transfer", path: "transfer.findings", always };
			const owners = [];
			const { reader } = harness({
				parts: [part],
				call: () => {
					throw thrown;
				},
				installed: (owner) => {
					owners.push(owner);
					return installed;
				}
			});
			const [answer] = await reader.round();
			expect(owners.every((owner) => owner === part.owner)).toBe(true);
			return [answer.state, answer.why];
		};
		const noLeaf = () => Object.assign(new Error("no leaf"), { code: "not-found", field: "path" });
		const table = [
			[false, true, ["absent", null]],
			[false, false, ["absent", null]],
			[true, true, ["failed", "missing"]],
			[true, false, ["failed", "missing"]],
			[undefined, true, ["failed", "missing"]],
			[undefined, false, ["missing", null]]
		];
		for (const [installed, always, expected] of table) {
			expect(await stateOf(installed, always, noLeaf()), `installed ${installed}, always ${always}`).toEqual(expected);
		}
		const others = [
			Object.assign(new Error("no record"), { code: "not-found" }),
			Object.assign(new Error("no record"), { code: "not-found", field: "subject" }),
			null,
			"not-found",
			Object.defineProperty({}, "code", {
				get() {
					throw new Error("no");
				}
			})
		];
		for (const thrown of others) {
			expect(await stateOf(false, false, thrown), "another not-found").toEqual(["failed", "error"]);
		}
		const { reader } = harness({
			parts: [{ name: "transfer", owner: "o", path: "p", always: false }],
			call: () => Promise.reject(noLeaf()),
			installed: () => {
				throw new Error("cannot tell");
			}
		});
		expect((await reader.round())[0].state).toBe("missing");
	});

	it("row 9: bad and double entries are counted and left out, and so is what comes after 500", async () => {
		const one = async (list) => {
			const { reader } = harness({ parts: two.slice(0, 1), call: () => list });
			return (await reader.round())[0];
		};
		const many = Array.from({ length: 501 }, (_, index) => good(`s${index}`));
		many[1] = good("s0");
		const cut = await one(many);
		expect([cut.findings.length, cut.bad, cut.unnamed], "501 entries with a double one").toEqual([499, 2, true]);
		expect(cut.findings.at(-1).subject).toBe("s499");
		expect(cut.broken).toEqual([]);

		const double = await one([good("a"), { ...good("a"), weight: "outage" }, good("b")]);
		expect(double, "the first of two counts").toEqual(result("server", "read", null, [good("a"), good("b")], { bad: 1 }));

		const full = await one(Array.from({ length: 500 }, (_, index) => good(`s${index}`)));
		expect([full.findings.length, full.bad, full.unnamed]).toEqual([500, 0, false]);

		const readable = await one([{ ...good("a"), weight: "x" }, good("b")]);
		expect(readable).toEqual(
			result("server", "read", null, [good("b")], { bad: 1, broken: [{ code: "server.listener", subject: "a" }] })
		);
		const foreign = await one([{ ...good("a"), code: "zones.down" }, good("b")]);
		expect([foreign.findings, foreign.bad, foreign.unnamed], "another part's code is readable").toEqual([[good("b")], 1, false]);
		const { reader } = harness({ parts: two.slice(0, 1), call: () => [good("a")] });
		const early = Date.parse("2026-12-24T14:00:00.000Z");
		expect((await reader.round(early))[0].findings[0].since, "the round's time bounds since").toBe("2026-12-24T14:00:00.000Z");
		const thrower = Object.defineProperty([good("b"), null], 1, {
			get() {
				throw new Error("no");
			}
		});
		expect(await one(thrower)).toEqual(result("server", "read", null, [good("b")], { bad: 1, unnamed: true }));
	});
});
