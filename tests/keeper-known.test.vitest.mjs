/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/keeper-known.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T00:00:00-08:00 (1798358400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * Strangers who go away and come back stay known (digby#169, rows 1, 6 to 10, 12 and 16). The keeper, the reader and `track`
 * are the real ones; row 10 has the real store too.
 */

import { scratchDir } from "@cldmv/rummage/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ack from "../src/lib/acknowledged.mjs";
import { createKeeper } from "../src/lib/keeper.mjs";
import { listed } from "../src/lib/listed.mjs";
import { PARTS } from "../src/lib/parts.mjs";
import { createReader } from "../src/lib/read.mjs";
import { createReports } from "../src/lib/reports.mjs";
import { ANN, compose, finding, JOB, NOW, rows, say, silence, writeParts } from "./helpers/parts.mjs";

const START = Date.parse(NOW);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const address = (last) => `10.0.10.${last}`;
const stranger = (last, more = {}) => ({
	code: "server.stranger",
	subject: address(last),
	weight: "outage",
	since: new Date(START - MINUTE).toISOString(),
	reason: "outside",
	values: { address: address(last), listeners: ["lan"], asked: 7 },
	link: "server",
	...more
});
const at = (...last) => last.map((number) => stranger(number));
const listener = (subject) => ({ code: "server.listener", subject, weight: "risk", since: new Date(START - MINUTE).toISOString() });

/** A store and a clock of the test's, and a `server` that answers what the test says. */
function harness() {
	const h = { time: START, ids: 0, db: new Map(), says: [], alls: 0, batches: [], refuse: false, unsaved: false, failAll: false };
	const make = () =>
		createKeeper({
			reader: createReader({
				parts: PARTS,
				call: (owner) => (owner === "@cldmv/digby-ext-server" ? structuredClone(h.says) : []),
				after: () => ({ done: new Promise(() => {}), cancel() {} }),
				installed: () => undefined
			}),
			reports: createReports({ raised: () => [], degraded: () => null }),
			store: {
				all: async () => {
					if (h.failAll) throw new Error("no");
					h.alls++;
					return [...h.db.values()].map((row) => structuredClone(row));
				},
				get: async (key) => (h.db.has(key) ? structuredClone(h.db.get(key)) : null),
				write: async (items) => {
					if (h.refuse) throw new Error("no");
					h.batches.push(structuredClone(items));
					for (const item of items) h.db.set(item.id, { ...h.db.get(item.id), ...structuredClone(item.fields), id: item.id });
				}
			},
			announce: { checks: () => {}, findings: () => {} },
			saved: (fn) => h.unsaved || fn(),
			id: () => `id-${++h.ids}`,
			now: () => h.time,
			log: () => {}
		});
	let keeper = make();
	/** A round in which `server` says this, `after` milliseconds after the one before. */
	h.round = async (says, after = 10_000) => {
		h.time += after;
		h.says = says;
		await keeper.round();
	};
	h.restart = () => (keeper = make());
	/** Nothing is asked about for long enough that what is open is over. */
	h.gone = async () => {
		await h.round([]);
		await h.round([], 11 * MINUTE);
	};
	h.open = () => keeper.now().open;
	/** A finding as `health.list` gives it. */
	h.shown = (id) => listed({ ids: [id] }, { rows: [...h.db.values()], memory: keeper.now(), now: h.time }).findings[0];
	/** A person says they know about it, until 19 days after the start. */
	h.acknowledge = (id) => {
		const row = h.db.get(id);
		const args = { reason: "Left out on purpose.", until: new Date(START + 19 * DAY).toISOString() };
		const made = ack.acknowledgement(args, { now: h.time, weight: row.held.weight, by: "p_ada", addresses: row.values?.addresses });
		h.db.set(id, { ...row, acknowledged: made });
		return made;
	};
	return h;
}

/** Strangers that were acknowledged and are over: the harness and what the person made. */
async function known(...last) {
	const h = harness();
	await h.round(at(...last));
	const made = h.acknowledge("id-1");
	await h.gone();
	return { h, made };
}

describe("strangers that come back", () => {
	it("row 1: a new finding with the same reason, day, person and weight, and it counts", async () => {
		const { h, made } = await known(1);
		await h.round(at(1), 3 * DAY);
		expect(h.open().map((one) => one.id)).toEqual(["id-2"]);
		expect(h.db.get("id-2").acknowledged).toEqual(made);
		expect(h.shown("id-2").counts).toBe(true);
	});

	it("row 6: after a restart, when it has been gone for more than a day", async () => {
		const { h, made } = await known(1);
		h.restart();
		await h.round([], 2 * DAY);
		await h.round(at(1), DAY);
		expect(h.db.get("id-2").acknowledged).toEqual(made);
	});

	it("row 7: the earlier end couldn't be stored, and both are written in one round", async () => {
		const h = harness();
		await h.round(at(1));
		const made = h.acknowledge("id-1");
		h.refuse = true;
		await h.gone();
		await h.round(at(1), MINUTE);
		expect(h.db.get("id-1").ended, "the end isn't stored").toBe(null);
		h.refuse = false;
		await h.round(at(1));
		expect(h.batches.at(-1).map((item) => [item.op, item.id])).toEqual([
			["update", "id-1"],
			["create", "id-2"]
		]);
		expect(h.db.get("id-2").acknowledged).toEqual(made);
	});

	it("row 8: written with the create only: taken back before the round was reported as saved, it stays taken back", async () => {
		const { h, made } = await known(1);
		h.unsaved = true;
		await h.round(at(1), 3 * DAY);
		expect(h.db.get("id-2").acknowledged).toEqual(made);
		h.db.set("id-2", { ...h.db.get("id-2"), acknowledged: null });
		h.unsaved = false;
		await h.round(at(1));
		expect(h.batches.at(-1).map((item) => [item.op, item.id])).toEqual([["update", "id-2"]]);
		expect(h.db.get("id-2").acknowledged).toBe(null);
	});

	it("row 9: rounds in which other codes open and end don't read the stored rows", async () => {
		const h = harness();
		for (let index = 0; index < 100; index++) await h.round([listener(`h${index}.example.com`)], 6 * MINUTE);
		expect([...h.db.values()].filter((row) => row.ended !== null).length, "they did end").toBeGreaterThan(90);
		// Once to load, once to clear up.
		expect(h.alls).toBe(2);
		await h.round(at(1));
		expect(h.alls).toBe(3);
	});

	it("row 12: back with one of them and another device: that one is new, and once it has left it counts again", async () => {
		const { h, made } = await known(1, 2);
		await h.round(at(1, 3), DAY);
		const back = h.shown("id-2");
		expect([back.counts, ack.newcomers(back, h.time)]).toEqual([false, [address(3)]]);
		await h.round(at(1));
		expect(h.shown("id-2").counts).toBe(true);
		expect(h.db.get("id-2").acknowledged).toEqual(made);
	});

	it("row 16: the stored rows can't be read: nothing is written and it shows as open, and the next round makes up for it", async () => {
		const { h, made } = await known(1);
		h.failAll = true;
		await h.round([...at(1), listener("a.example.com")], 3 * DAY);
		const { id } = h.open().find((one) => one.code === "server.stranger");
		expect([h.db.size, h.shown(id).counts]).toEqual([1, false]);
		h.failAll = false;
		await h.round([...at(1), listener("a.example.com")]);
		expect([h.db.size, h.db.get(id).acknowledged, h.shown(id).counts]).toEqual([3, made, true]);
	});
});

describe("with the real store", () => {
	let t = null;

	beforeEach(() => {
		// Without real intervals the job runs only when the test runs it.
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		vi.setSystemTime(new Date(NOW));
		silence();
	});
	afterEach(async () => {
		await t?.close();
		t = null;
		silence();
		vi.useRealTimers();
	});

	const round = async (ms = 10_000) => {
		vi.setSystemTime(Date.now() + ms);
		await t.scheduler.run(JOB);
		await t.actions.idle();
	};
	const found = async () => (await t.as(ANN).invoke("health.list")).find((one) => one.code === "server.stranger" && one.ended === null);
	const records = () => rows(t).filter((row) => row.data.code === "server.stranger");

	it("row 10: known, over, back: health.list counts it, and there is one record more", { timeout: 20_000 }, async () => {
		const { roots } = writeParts({ server: "leaf" });
		const strangers = [10, 11].map((last) => finding("server.stranger", address(last), { reason: "outside", values: { address: address(last) } }));
		say("server", strangers);
		t = await compose({ roots, data: scratchDir("health-data-") });
		await round();
		const first = await found();
		const args = { reason: "Known.", until: "2026-12-30T12:00:00.000Z" };
		await t.as(ANN).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "acknowledge", id: first.id, args });

		say("server", []);
		await round();
		await round(11 * MINUTE);
		expect([await found(), records().length]).toEqual([undefined, 1]);

		say("server", strangers);
		await round();
		const back = await found();
		expect(back.id).not.toBe(first.id);
		expect([back.counts, back.acknowledged?.reason, records().length]).toEqual([true, "Known.", 2]);
	});
});
