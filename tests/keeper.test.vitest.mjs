/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/keeper.test.vitest.mjs
 *	@Date: 2026-12-24T02:15:30-08:00 (1798107330)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:15:30-08:00 (1798107330)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* What happens in a round. The reader, the reports and `track` are the real ones; the store, the clock and the answers of the parts are the test's. */

import { describe, expect, it } from "vitest";
import { createKeeper } from "../src/lib/keeper.mjs";
import { PARTS } from "../src/lib/parts.mjs";
import { createReader } from "../src/lib/read.mjs";
import { createReports } from "../src/lib/reports.mjs";
import { emptied } from "../src/lib/stored.mjs";

const START = Date.parse("2026-12-24T12:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const iso = (time) => new Date(time).toISOString();

const finding = (code, subject, more = {}) => ({ code, subject, weight: "risk", since: iso(START - MINUTE), ...more });
const row = (key, code, subject, more = {}) => ({
	id: key,
	rowVersion: 1,
	code,
	subject,
	held: { weight: "risk", since: iso(START - MINUTE) },
	since: iso(START - MINUTE),
	ended: null,
	falls: [],
	reason: null,
	values: null,
	link: null,
	...more
});

/** A store, a clock and seven parts that answer what the test says. `shared` lets a second keeper go on with them. */
function harness({ rows = [], shared } = {}) {
	const h = shared ?? {
		time: START,
		ids: 0,
		db: new Map(rows.map((r) => [r.id, structuredClone(r)])),
		answers: {},
		raised: [],
		raisedFails: false,
		degraded: null
	};
	Object.assign(h, { writes: [], checks: [], findings: [], asked: 0, logs: [], failAll: false, failWrite: false, takeBack: false, noSaved: false, allCalls: 0 });
	const call = (owner) => {
		h.asked++;
		const answer = h.answers[PARTS.find((part) => part.owner === owner).name] ?? [];
		if (answer === "throws") throw new Error("broken");
		return structuredClone(answer);
	};
	const store = {
		async all() {
			h.allCalls++;
			if (h.failAll) throw new Error("no store");
			return [...h.db.values()].filter((r) => !r.deletedAt).map((r) => structuredClone(r));
		},
		async get(key) {
			return h.db.has(key) ? structuredClone(h.db.get(key)) : null;
		},
		async write(items) {
			if (h.failWrite) throw new Error("disk full");
			h.writes.push(structuredClone(items));
			if (h.takeBack) return;
			for (const item of items) {
				const old = h.db.get(item.id);
				if (item.op === "delete") h.db.set(item.id, { ...old, deletedAt: iso(h.time) });
				else h.db.set(item.id, { ...old, ...structuredClone(item.fields), id: item.id, rowVersion: (old?.rowVersion ?? 0) + 1 });
			}
		}
	};
	const keeper = createKeeper({
		reader: createReader({ parts: PARTS, call, after: () => ({ done: new Promise(() => {}), cancel() {} }), installed: () => undefined }),
		reports: createReports({
			raised: () => {
				if (h.raisedFails) throw new Error("no");
				return structuredClone(h.raised);
			},
			degraded: () => h.degraded
		}),
		store,
		announce: { checks: () => h.checks.push(h.time), findings: (ids) => h.findings.push([...ids]) },
		saved: (fn) => {
			if (!h.noSaved && !h.takeBack) fn();
		},
		id: () => `id-${++h.ids}`,
		now: () => h.time,
		log: (line) => h.logs.push(line)
	});
	h.keeper = keeper;
	/** One round, then the clock goes on. */
	h.round = async (after = 10_000) => {
		await keeper.round();
		h.time += after;
	};
	h.rounds = async (count) => {
		for (let index = 0; index < count; index++) await h.round();
	};
	h.open = () => keeper.now().open;
	h.byCode = (code) => h.open().find((o) => o.code === code);
	return h;
}

const ops = (items) => items.map((item) => item.op).sort();

describe("keeper", () => {
	it("row 6: seventy rounds with nothing wrong, and a deployment problem raised then is seen", async () => {
		const h = harness();
		await h.rounds(70);
		expect(h.open(), "no health.source for app").toEqual([]);
		h.raised = [{ id: "deploy-1", kind: "deploy", reason: "rolled back", at: iso(h.time), raisedAt: iso(h.time) }];
		await h.round();
		expect(h.open().map((o) => [o.code, o.subject])).toEqual([["app.deploy", "deploy-1"]]);
	});

	it("row 7: while the store can't be read nobody is asked, then the stored ids go on", async () => {
		const h = harness({ rows: [row("kept", "server.listener", "a.example.com")] });
		h.answers.server = [finding("server.listener", "a.example.com")];
		h.failAll = true;
		await h.rounds(2);
		expect(h.asked, "nobody asked").toBe(0);
		expect(h.writes).toEqual([]);
		expect(h.keeper.now()).toBeNull();
		expect(h.logs, "logged once").toHaveLength(1);
		expect(h.keeper.checks().failing, "and shown").toEqual(["load"]);
		h.failAll = false;
		await h.round();
		expect(h.open().map((o) => o.id)).toEqual(["kept"]);
		expect(h.writes).toEqual([]);
		expect(h.keeper.checks().failing).toEqual([]);
	});

	it("row 8: of one that opens, one that changes, one that ends and one that stays, exactly three are written", async () => {
		const h = harness();
		const one = (name, weight = "risk") => finding("server.listener", `${name}.example.com`, { weight });
		h.answers.server = [one("a"), one("b"), one("c")];
		await h.round();
		const ids = Object.fromEntries(h.open().map((o) => [o.subject[0], o.id]));
		h.db.get(ids.a).acknowledged = { reason: "known", until: iso(START + DAY), by: null, weight: "risk" };
		h.answers.server = [one("a"), one("c")];
		await h.round(11 * MINUTE);
		h.writes.length = 0;
		h.answers.server = [one("a", "outage"), one("c"), one("d")];
		await h.round();
		expect(h.writes).toHaveLength(1);
		const [items] = h.writes;
		expect(ops(items)).toEqual(["create", "update", "update"]);
		expect(items.map((item) => item.id).sort()).toEqual([ids.a, ids.b, h.open().find((o) => o.subject.startsWith("d")).id].sort());
		for (const item of items) {
			expect(item.fields).not.toHaveProperty("acknowledged");
			expect(item.fields).not.toHaveProperty("closed");
		}
		expect(h.db.get(ids.a).acknowledged).toMatchObject({ reason: "known" });
		expect(h.db.get(ids.b).ended).not.toBeNull();
	});

	it("row 9: a write that fails or is taken back is made up once, also an end after 25 hours", async () => {
		const h = harness();
		h.answers.server = [finding("server.listener", "a.example.com")];
		h.failWrite = true;
		await h.round();
		h.failWrite = false;
		h.takeBack = true;
		await h.round();
		h.takeBack = false;
		expect(h.db.size).toBe(0);
		h.writes.length = 0;
		await h.round();
		expect(h.writes, "written then").toHaveLength(1);
		expect(h.db.size).toBe(1);
		await h.rounds(5);
		expect(h.writes, "and never again").toHaveLength(1);

		h.answers.server = [];
		h.failWrite = true;
		await h.round(11 * MINUTE);
		await h.round(25 * 60 * MINUTE);
		await h.round();
		expect(h.keeper.now().ended.map((o) => o.subject), "still listed as over").toEqual(["a.example.com"]);
		h.failWrite = false;
		await h.round();
		expect([...h.db.values()][0].ended, "the end is stored").not.toBeNull();
		expect(h.keeper.now().ended).toEqual([]);
	});

	it("row 10: a create that was stored but never reported as saved becomes an update", async () => {
		const h = harness();
		h.answers.server = [finding("server.listener", "a.example.com")];
		h.noSaved = true;
		await h.round();
		h.noSaved = false;
		await h.round();
		expect(h.writes.map(ops)).toEqual([["create"], ["update"]]);
		await h.round();
		expect(h.writes).toHaveLength(2);
	});

	it("row 11: a round asked for during a round is the same round", async () => {
		const h = harness();
		h.answers.server = [finding("server.listener", "a.example.com")];
		const first = h.keeper.round();
		const second = h.keeper.round();
		expect(second, "the same promise").toBe(first);
		await Promise.all([first, second]);
		expect(h.asked).toBe(PARTS.length);
		expect(h.writes).toHaveLength(1);
	});

	it("row 12: a thousand rounds without a change write nothing and announce the checks every five minutes", async () => {
		const h = harness();
		h.answers.server = [finding("server.listener", "a.example.com")];
		await h.round();
		h.writes.length = 0;
		await h.rounds(999);
		expect(h.writes, "no write").toEqual([]);
		expect([34, 35]).toContain(h.checks.length);
		expect(h.findings).toEqual([]);
	});

	it("row 13: changes without a write are announced once a minute, and again when the action was taken back", async () => {
		const h = harness();
		const value = (n) => [finding("server.listener", "a.example.com", { values: { n } })];
		const forwarder = finding("resolver.forwarders", "upstream");
		h.answers.server = value(0);
		h.answers.resolver = [forwarder];
		await h.round();
		const server = h.byCode("server.listener").id;
		const resolver = h.byCode("resolver.forwarders").id;
		h.writes.length = 0;
		for (let n = 1; n <= 60; n++) {
			h.answers.server = value(n);
			await h.round();
		}
		expect(h.writes).toEqual([]);
		expect(h.findings.length).toBeGreaterThan(0);
		expect(h.findings.length, "at most one a minute").toBeLessThanOrEqual(11);
		for (const ids of h.findings) expect(ids).toContain(server);

		await h.round(2 * MINUTE);
		await h.round(2 * MINUTE);
		let checks = h.checks.length;
		h.findings.length = 0;
		h.answers.resolver = "throws";
		await h.round(2 * MINUTE);
		expect(h.checks.length, "the failing part is announced in that round").toBe(checks + 1);
		expect(h.findings).toEqual([[resolver]]);

		h.answers.resolver = [forwarder];
		h.takeBack = true;
		await h.round();
		h.takeBack = false;
		checks = h.checks.length;
		h.findings.length = 0;
		await h.round();
		expect(h.checks.length, "the part again").toBe(checks + 1);
		expect(h.findings, "the ids again").toEqual([[resolver]]);

		const c = harness();
		c.answers.resolver = [finding("resolver.clock", "clock")];
		c.answers.server = [finding("server.certificate", "dns.example.com", { reason: "expired" })];
		await c.rounds(12);
		const certificate = c.byCode("server.certificate").id;
		c.findings.length = 0;
		c.answers.resolver = [];
		await c.rounds(30);
		expect(c.findings.flat(), "not while the cause holds").not.toContain(certificate);
		await c.rounds(40);
		expect(c.byCode("resolver.clock")).toBeUndefined();
		expect(c.findings.flat(), "the consequence is announced").toContain(certificate);
	});

	it("row 14: a closed deployment problem stays closed until rummage drops it or raises it anew", async () => {
		const h = harness();
		const raisedAt = iso(h.time);
		const problem = { id: "deploy-1", kind: "deploy", reason: "rolled back", at: raisedAt, raisedAt };
		h.raised = [problem];
		await h.round();
		const first = h.byCode("app.deploy").id;
		h.keeper.close("deploy-1", iso(h.time));
		await h.round();
		expect(h.open(), "over in the next round").toEqual([]);
		for (let index = 0; index < 20; index++) {
			h.raisedFails = index % 3 === 1;
			await h.round();
			expect(h.open(), `round ${index}`).toEqual([]);
		}
		h.raisedFails = false;
		h.raised = [];
		await h.round();
		h.raised = [problem];
		await h.round();
		expect(h.open().map((o) => o.subject), "forgotten, so it opens").toEqual(["deploy-1"]);
		expect(h.open()[0].id).not.toBe(first);

		const stored = row("closed", "app.deploy", "deploy-2", { ended: iso(START - MINUTE), held: { weight: "none", since: iso(START - MINUTE) }, closed: { at: iso(START - MINUTE), by: null } });
		const again = harness({ rows: [stored] });
		again.raised = [{ ...problem, id: "deploy-2", raisedAt: iso(START - 5 * MINUTE) }];
		await again.round();
		expect(again.open(), "raised before the closing").toEqual([]);
		const anew = harness({ rows: [stored] });
		anew.raised = [{ ...problem, id: "deploy-2", raisedAt: iso(START) }];
		await anew.round();
		expect(anew.open().map((o) => o.subject), "raised after the closing").toEqual(["deploy-2"]);

		const earlier = row("earlier", "app.deploy", "deploy-3", { ended: iso(START - MINUTE), held: { weight: "none", since: iso(START - MINUTE) }, closed: { at: iso(START - MINUTE), by: null } });
		const reopened = harness({ rows: [earlier, row("reopened", "app.deploy", "deploy-3")] });
		await reopened.round();
		await reopened.round();
		expect(reopened.open().map((o) => o.id), "opened again after the closing, then restarted").toEqual(["reopened"]);

		// Closed, and the server stopped before the end was stored. This start raises the same id again.
		const overtaken = harness({ rows: [row("unfinished", "app.deploy", "deploy-4", { closed: { at: iso(START - MINUTE), by: null } })] });
		overtaken.raised = [{ ...problem, id: "deploy-4", raisedAt: iso(START) }];
		await overtaken.round();
		const newer = overtaken.open().map((o) => o.id);
		expect(newer, "one new finding").toHaveLength(1);
		expect(newer).not.toContain("unfinished");
		expect(overtaken.db.get("unfinished").ended, "the closed one ended when it was closed").toBe(iso(START - MINUTE));
		const next = harness({ shared: overtaken });
		next.raised = [];
		await next.rounds(2);
		expect(next.open().map((o) => o.id), "the old closing doesn't end the newer one").toEqual(newer);

		const during = harness({ rows: [row("during", "app.deploy", "deploy-5")] });
		const loading = during.keeper.round();
		during.keeper.close("deploy-5", iso(START));
		await loading;
		expect(during.open(), "closed while the rows were being read").toEqual([]);
	});

	it("row 15: findings of a part that no longer exists are over in the first round", async () => {
		const h = harness({
			rows: [row("gone", "gone.thing", "a"), row("source-gone", "health.source", "gone"), row("source-app", "health.source", "app")]
		});
		await h.round();
		expect(h.open().map((o) => o.id)).toEqual(["source-app"]);
		expect(h.writes).toHaveLength(1);
		expect(h.writes[0].map((item) => item.id).sort()).toEqual(["gone", "source-gone"]);
		expect(h.db.get("gone").ended).not.toBeNull();
	});

	it("row 16: what ended more than 90 days ago is emptied and removed, a hundred a round", async () => {
		const over = (key, days, sinceDays = days) =>
			row(key, "server.listener", `${key}.example.com`, {
				held: { weight: "none", since: iso(START - days * DAY) },
				since: iso(START - sinceDays * DAY),
				ended: iso(START - days * DAY)
			});
		const rows = [over("young", 89, 100), over("edge", 91), row("open", "server.listener", "open.example.com", { since: iso(START - 200 * DAY) })];
		for (let index = 0; index < 250; index++) rows.push(over(`old-${index}`, 100));
		const h = harness({ rows });
		h.answers.server = [finding("server.listener", "open.example.com")];
		const removed = () => [...h.db.values()].filter((r) => r.deletedAt).length;
		const counts = [];
		for (let index = 0; index < 5; index++) {
			await h.round();
			counts.push(removed());
		}
		expect(counts).toEqual([100, 200, 251, 251, 251]);
		expect(h.db.get("young").deletedAt).toBeUndefined();
		expect(h.db.get("open").deletedAt).toBeUndefined();
		for (const items of h.writes) {
			expect(items.length).toBeLessThanOrEqual(200);
			for (const [index, item] of items.entries()) {
				if (item.op !== "delete") continue;
				expect(items[index - 1]).toEqual({ op: "update", id: item.id, fields: emptied() });
			}
		}
		expect(h.db.get("edge").subject).toBeNull();
	});
});
