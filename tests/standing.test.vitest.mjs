/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/standing.test.vitest.mjs
 *	@Date: 2026-12-25T00:00:00-08:00 (1798185600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T00:00:00-08:00 (1798185600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* What the top of the page says, and where each of its two sources stands. */

import { describe, expect, it } from "vitest";
import { answered, broke, copied, failed, landed, source } from "../src/lib/source.mjs";
import { LINES, standing, unanswered } from "../src/lib/standing.mjs";

const AT = "2026-12-24T11:59:00.000Z";

const part = (name, state = "read", { why = null, bad = 0, since = null } = {}) => ({ name, state, since, why, bad });
const row = (more = {}) => ({ finished: AT, parts: [part("server")], failing: [], stopped: false, again: 60_000, open: 0, ...more });
const stale = (more = {}) => row({ $action: { state: "stale" }, ...more });
const groups = (more = {}) => ({ things: 0, outages: 0, pressing: 0, acknowledged: [], ...more });

/** The answer for two shown, confirmed sources, changed as given. */
function say({ checks = {}, findings = {} } = {}) {
	const base = { state: "shown", first: false, refused: false };
	return standing({ checks: { ...base, row: row(), ...checks }, findings: { ...base, groups: groups(), ...findings } });
}
const keys = (given) => say(given).lines.map((line) => line.key);
const said = (given) => say(given).lines.map(({ key, tone, params }) => [key, tone, params]);

describe("standing", () => {
	it("row 1: every line, with key, tone and params, in one order", () => {
		expect(said()).toEqual([["fine", "success", {}]]);
		expect(say().fine).toBe(true);
		expect(said({ checks: { state: "denied" } })).toEqual([["denied", "neutral", {}]]);
		expect(said({ findings: { groups: groups({ things: 2 }) } })).toEqual([["problems", "warn", { count: 2 }]]);
		expect(said({ findings: { groups: groups({ things: 2, outages: 1 }) } })).toEqual([["problems-outage", "error", { count: 2, outages: 1 }]]);
		expect(said({ findings: { state: "loading" } })).toEqual([["loading", "neutral", {}]]);
		expect(said({ checks: { state: "unread", row: undefined } })).toEqual([["unread", "warn", {}]]);
		expect(said({ findings: { state: "failed" } })).toEqual([["failed", "error", {}]]);
		expect(said({ findings: { state: "broken" } })).toEqual([["broken", "error", {}]]);
		expect(said({ checks: { row: stale() } })).toEqual([["stale", "warn", { at: AT }]]);
		expect(said({ checks: { row: stale({ finished: null }) } })).toEqual([["stale-start", "warn", {}]]);
		expect(said({ checks: { row: row({ stopped: true }) } })).toEqual([["stopped", "error", { at: AT }]]);
		expect(said({ checks: { row: row({ stopped: true, finished: null }) } })).toEqual([["stopped-start", "error", {}]]);
		expect(said({ checks: { row: row({ finished: null, parts: [], open: null }) } })).toEqual([["starting", "neutral", {}]]);
		expect(said({ checks: { row: row({ parts: [part("zones", "failed", { why: "error" })] }) } })).toEqual([["unanswered", "warn", { count: 1 }]]);
		const failing = (kind) => said({ checks: { row: row({ failing: [kind] }) } });
		expect(failing("load")).toEqual([["failing.load", "error", {}]]);
		expect(failing("write")).toEqual([["failing.write", "error", {}]]);
		expect(failing("clearing")).toEqual([["failing.clearing", "warn", {}]]);
		expect(failing("announcement of findings")).toEqual([["failing.telling", "warn", {}]]);
		expect(failing("something else")).toEqual([["failing.other", "error", { kind: "something else" }]]);
		expect(said({ checks: { row: row({ open: 1 }) } })).toEqual([["differs", "neutral", {}]]);
		expect(said({ findings: { groups: groups({ acknowledged: [{}, {}] }) } })).toEqual([["quiet", "neutral", { count: 2 }]]);
	});

	it("row 1: the order when they all apply, and an unconfirmed copy", () => {
		const failing = ["other thing", "announcement of the checks", "clearing", "announcement of findings", "write", "load"];
		const all = { parts: [part("zones", "missing")], failing, open: 5 };
		const listed = { findings: { groups: groups({ things: 1, outages: 1, pressing: 1 }) } };
		const rest = ["unanswered", "failing.load", "failing.write", "failing.clearing", "failing.telling", "failing.other", "differs"];
		expect(keys({ checks: { row: row({ ...all, stopped: true }) }, ...listed })).toEqual(["problems-outage", "stopped", ...rest]);
		expect(keys({ checks: { row: stale(all) }, ...listed })).toEqual(["problems-outage", "stale", ...rest]);
		expect(keys({ checks: { state: "unread", row: undefined }, findings: { state: "failed" } })).toEqual(["unread", "failed"]);
		expect(keys({ checks: { state: "failed", row: undefined }, findings: { state: "broken" } })).toEqual(["failed", "broken"]);
		expect(keys({ checks: { state: "unread", row: undefined }, findings: { state: "loading" } })).toEqual(["loading", "unread"]);
		expect(keys({ checks: { row: stale(), first: true } }), "while first").toEqual(["loading"]);
		expect(keys({ checks: { row: stale() }, findings: { first: true } }), "while first").toEqual(["loading"]);
		expect(keys({ checks: { refused: true } }), "a refused source").toEqual(["stale"]);
		expect(keys({ findings: { refused: true } }), "the other one").toEqual(["stale"]);
		for (const line of say({ checks: { row: row({ ...all, stopped: true }) }, ...listed }).lines) expect(LINES).toContain(line.key);
	});

	it("row 2: whatever can't be told is never fine and never green", () => {
		const cases = [];
		for (const state of ["loading", "unread", "failed", "denied", "broken"]) {
			cases.push([`checks ${state}`, { checks: { state, row: undefined } }]);
			cases.push([`findings ${state}`, { findings: { state } }]);
		}
		for (const kind of ["load", "write", "clearing", "announcement of the checks", "announcement of findings", "new"]) {
			cases.push([`failing ${kind}`, { checks: { row: row({ failing: [kind] }) } }]);
		}
		cases.push(["part failed", { checks: { row: row({ parts: [part("zones", "failed", { why: "slow" })] }) } }]);
		cases.push(["part missing", { checks: { row: row({ parts: [part("transfer", "missing")] }) } }]);
		cases.push(["part with a bad entry", { checks: { row: row({ parts: [part("zones", "read", { bad: 1 })] }) } }]);
		cases.push(["stale", { checks: { row: stale() } }]);
		cases.push(["checks refused", { checks: { refused: true } }]);
		cases.push(["findings refused", { findings: { refused: true } }]);
		cases.push(["stopped", { checks: { row: row({ stopped: true }) } }]);
		cases.push(["not finished", { checks: { row: row({ finished: null }) } }]);
		for (const [name, given] of cases) {
			const result = say(given);
			expect(result.fine, name).toBe(false);
			expect(
				result.lines.filter((line) => line.tone === "success"),
				name
			).toEqual([]);
		}
	});

	it("row 3: a part with a bad entry didn't answer, one that isn't in the app doesn't count", () => {
		const parts = [
			part("server"),
			part("zones", "read", { bad: 1 }),
			part("transfer", "absent"),
			part("views", "failed", { why: "missing", since: AT }),
			part("resolver", "failed", { why: "shape" }),
			part("machines", "missing")
		];
		expect(unanswered(parts)).toEqual([
			{ name: "zones", since: null, why: { key: "why.bad", params: { count: 1 } } },
			{ name: "views", since: AT, why: { key: "why.failed-missing", params: {} } },
			{ name: "resolver", since: null, why: { key: "why.shape", params: {} } },
			{ name: "machines", since: null, why: { key: "why.missing", params: {} } }
		]);
		expect(keys({ checks: { row: row({ parts: [part("server"), part("transfer", "absent")] }) } })).toEqual(["fine"]);
	});

	it("row 4: a stale copy that says stopped reads stale", () => {
		expect(keys({ checks: { row: stale({ stopped: true }) } })).toEqual(["stale"]);
	});

	it("row 5: a number that differs either way is read again", () => {
		const two = (open, pressing) => {
			const result = say({ checks: { row: row({ open }) }, findings: { groups: groups({ pressing }) } });
			return [result.lines.map((line) => line.key), result.reread];
		};
		expect(two(1, 0), "the list lacks one").toEqual([["differs"], true]);
		expect(two(0, 1), "the checks lack one").toEqual([["differs"], true]);
		expect(two(1, 1)).toEqual([["fine"], false]);
		expect(two(null, 1)).toEqual([["fine"], false]);
	});

	it("row 6: only acknowledged ones are quiet and not fine, only a note is fine", () => {
		const quiet = say({ findings: { groups: groups({ acknowledged: [{}] }) } });
		expect([quiet.lines.map((line) => line.key), quiet.fine]).toEqual([["quiet"], false]);
		expect(keys({ findings: { groups: groups({ open: [{}] }) } })).toEqual(["fine"]);
	});

	it("row 33: a finding rummage couldn't read again isn't confirmed, and the page asks soon", () => {
		const rows = [{ id: "a" }, { id: "b", $action: { state: "stale" } }];
		expect(keys({ findings: { rows } })).toEqual(["stale"]);
		expect(keys({ findings: { rows, groups: groups({ acknowledged: [{}] }) } }), "never nothing new").toEqual(["stale"]);
		expect(keys({ findings: { rows: [{ id: "a", $action: { state: "syncing" } }] } })).toEqual(["fine"]);
		const unsure = (given) => say(given).unsure;
		expect(unsure()).toBe(false);
		expect(unsure({ findings: { rows } })).toBe(true);
		expect(unsure({ checks: { row: stale() } })).toBe(true);
		expect(unsure({ findings: { state: "failed", refused: true } })).toBe(true);
		expect(unsure({ findings: { state: "denied" } })).toBe(true);
	});

	it("row 6: which sections have something to stand on", () => {
		expect(say().show).toEqual({ findings: true, parts: true });
		expect(say({ findings: { state: "failed" } }).show).toEqual({ findings: false, parts: true });
		expect(say({ checks: { state: "unread", row: undefined } }).show).toEqual({ findings: true, parts: false });
		expect(say({ checks: { state: "denied" } }).show).toEqual({ findings: false, parts: false });
	});
});

describe("a source", () => {
	const denied = Object.assign(new Error("no"), { code: "PERMISSION_DENIED" });
	const gone = new Error("gone");

	it("row 31: no rows of health are never read, no findings are an answer", () => {
		expect(landed(source({ always: true }), []).state).toBe("unread");
		expect(landed(source(), []).state).toBe("shown");
		expect(landed(source({ always: true }), [{}]).state).toBe("shown");
	});

	it("row 31: what was read stays when an ask fails, until one succeeds", () => {
		const shown = landed(source(), [1]);
		const after = failed(shown, gone, true);
		expect([after.state, after.refused, after.first, after.rows]).toEqual(["shown", true, false, [1]]);
		expect(answered(after, [1], after.version).refused).toBe(false);
		expect(failed(source(), gone, true).state).toBe("failed");
		expect(failed(landed(source({ always: true }), []), gone, true).state).toBe("unread");
		const read = failed(shown, gone, false);
		expect([read.refused, read.first], "a read that isn't an ask").toEqual([false, true]);
		expect(broke(shown).state).toBe("broken");
	});

	it("row 31: a refusal stays one over the empty list that follows it", () => {
		const no = failed(landed(source(), [1]), denied, true);
		expect([no.state, no.rows]).toEqual(["denied", []]);
		expect(landed(no, []).state).toBe("denied");
		expect(answered(no, [], no.version).state).toBe("shown");
	});

	/* One row for each order in which reads can end. Shown: the state, the rows, `first` and `refused`. */
	const start = source();
	const newer = () => landed(failed(start, gone, true), [2]);
	const refusal = () => failed(start, denied, true);
	const ORDERS = [
		["an older copy read after newer rows", () => copied(newer(), [1], start.version), ["shown", [2], false, true]],
		["an older copy read after a refusal", () => copied(refusal(), [1], start.version), ["denied", [], false, true]],
		["an older ask after newer rows", () => answered(newer(), [1], start.version), ["shown", [2], false, false]],
		["an older ask after a refusal", () => answered(refusal(), [1], start.version), ["denied", [], false, false]],
		["an ask begun after a refusal", () => answered(refusal(), [1], refusal().version), ["shown", [1], false, false]],
		["an older refusal after a newer answer", () => failed(answered(start, [2], start.version), denied, false), ["denied", [], false, false]],
		["an older failed ask after newer rows", () => failed(landed(start, [2]), gone, true), ["shown", [2], false, true]],
		["a copy read after an ask that failed first", () => copied(failed(start, gone, true), [1], start.version), ["shown", [1], false, true]]
	];
	it.each(ORDERS)("row 31: %s", (_order, read, shown) => {
		const after = read();
		expect([after.state, after.rows, after.first, after.refused]).toEqual(shown);
		if (after.state !== "denied") return;
		// Only "no access", whatever the other source is doing.
		const page = standing({ checks: source({ always: true }), findings: after });
		expect(page.lines.map((one) => one.key)).toEqual(["denied"]);
	});
});
