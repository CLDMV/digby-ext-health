/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/compose-health.test.vitest.mjs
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

/* Health on a real host: the parts, a restart, who may ask, and being switched off. */

import { scratchDir } from "@cldmv/rummage/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANN, compose, finding, JOB, MINUTE, NOW, person, rows, say, silence, writeParts, writeRoles } from "./helpers/parts.mjs";

let t = null;

beforeEach(() => {
	// Without real intervals the job runs only when a test runs it.
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	silence();
});
afterEach(async () => {
	await t?.close();
	t = null;
	vi.useRealTimers();
});

const later = (ms) => vi.setSystemTime(Date.now() + ms);
const round = async (ms = 10_000) => {
	later(ms);
	await t.scheduler.run(JOB);
};
const list = (filter) => t.as(ANN).invoke("health.list", filter);
const checks = () => t.as(ANN).invoke("health.checks");
const open = async () => (await list()).filter((item) => item.ended === null);
const bySubject = async () => Object.fromEntries((await list()).map((item) => [item.subject, item]));
const restart = async (options) => {
	await t.close();
	t = await compose(options);
};

describe("health on a host", () => {
	it("row 19: each part is read, broken or missing as it is", async () => {
		const { roots } = writeParts({ server: "leaf", zones: "leaf", views: "none", resolver: "closed" });
		say("server", [finding("server.listener", "dns.example.com")]);
		say("zones", "throws");
		t = await compose({ roots });
		await round();
		const parts = Object.fromEntries((await checks()).parts.map((part) => [part.name, [part.state, part.why]]));
		expect(parts.server).toEqual(["read", null]);
		expect(parts.zones).toEqual(["failed", "error"]);
		expect(parts.views).toEqual(["failed", "missing"]);
		expect(parts.resolver).toEqual(["failed", "error"]);
		expect(parts.transfer).toEqual(["missing", null]);
		expect(parts.app).toEqual(["read", null]);
		expect((await list()).map((item) => item.subject)).toEqual(["dns.example.com"]);
	});

	it("row 20: a restart goes on with the same findings and what had happened to them", async () => {
		const { roots } = writeParts({ server: "leaf" });
		const data = scratchDir("health-data-");
		const names = (list) => list.map((name) => finding("server.listener", `${name}.example.com`));
		const d = (weight) => finding("server.listener", "d.example.com", { weight });
		say("server", [...names(["a", "b", "c"]), d("outage")]);
		t = await compose({ roots, data });
		await round();
		say("server", [...names(["a", "b", "c"]), d("note")]);
		await round();
		await round(11 * MINUTE);
		say("server", names(["a", "b", "c"]));
		await round();
		await round(11 * MINUTE);
		const before = await bySubject();
		expect(before["d.example.com"].ended).not.toBeNull();

		say("server", "throws");
		await restart({ roots, data });
		await round();
		await round(11 * MINUTE);
		const after = await bySubject();
		for (const name of ["a", "b", "c"]) expect(after[`${name}.example.com`]?.id, name).toBe(before[`${name}.example.com`].id);
		expect(after["b.example.com"].ended, "open while its part doesn't answer").toBeNull();
		say("server", names(["a", "c"]));
		await round();
		await round(9 * MINUTE);
		expect((await bySubject())["b.example.com"].ended, "open for 10 min after the answer").toBeNull();
		await round(2 * MINUTE);
		expect((await bySubject())["b.example.com"].ended).not.toBeNull();

		say("server", [...names(["a", "c"]), d("outage")]);
		await round();
		const again = (await open()).find((item) => item.subject === "d.example.com");
		expect(again.id).not.toBe(before["d.example.com"].id);
		say("server", names(["a", "c"]));
		await round();
		await round(30 * MINUTE);
		expect((await open()).map((item) => item.subject), "two falls make it wait 6 h").toContain("d.example.com");
		await round(6 * 60 * MINUTE);
		expect((await open()).map((item) => item.subject)).not.toContain("d.example.com");
	});

	it("row 21: a stored certificate finding still has its cause after a restart", async () => {
		const { roots } = writeParts({ server: "leaf", resolver: "leaf" });
		const data = scratchDir("health-data-");
		say("resolver", [finding("resolver.clock", "clock")]);
		say("server", [finding("server.certificate", "dns.example.com", { reason: "expired" })]);
		t = await compose({ roots, data });
		await round();
		say("server", "throws");
		await restart({ roots, data });
		await round();
		const after = await bySubject();
		expect(after["dns.example.com"]?.unchecked).toBeTruthy();
		expect(after["dns.example.com"]?.cause, "the cause").toBe(after.clock.id);
	});

	it("row 22: only who has the right lists, checks, runs and acknowledges", async () => {
		const { dir, roots } = writeParts({ server: "leaf" });
		say("server", [finding("server.listener", "dns.example.com")]);
		t = await compose({ roots, roles: writeRoles(dir) });
		await round();
		const [{ id }] = await list();
		const until = new Date(Date.now() + 24 * 60 * MINUTE).toISOString();
		const acknowledge = (identity) => t.as(identity).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: "acknowledge", id, args: { reason: "known", until } });
		const denied = { code: "PERMISSION_DENIED" };
		for (const identity of [person("bob"), null]) {
			for (const command of ["health.list", "health.checks", "health.run"]) {
				await expect(t.as(identity).invoke(command), `${command} as ${identity?.sub ?? "nobody"}`).rejects.toMatchObject(denied);
			}
			await expect(acknowledge(identity), `acknowledge as ${identity?.sub ?? "nobody"}`).rejects.toMatchObject(denied);
		}
		await expect(acknowledge(person("dave")), "view alone").rejects.toMatchObject(denied);
		const refused = await acknowledge(person("carol")).then(
			(answer) => ({ answer }),
			(error) => ({ error })
		);
		expect(refused.error, "acknowledge alone").toMatchObject(denied);
		expect(`${refused.error.message} ${JSON.stringify(refused.error)}`).not.toContain("dns.example.com");
		expect(rows(t)[0].data.acknowledged ?? null).toBeNull();

		await expect(list()).resolves.toHaveLength(1);
		await expect(checks()).resolves.toMatchObject({ id: "health" });
		await expect(t.as(ANN).invoke("health.run")).resolves.toMatchObject({ id: "health" });
		await expect(acknowledge(ANN)).resolves.toMatchObject({ status: "applied" });
	});

	it("row 29: how the check stands, and a change that isn't written, are announced on the host", async () => {
		const { roots } = writeParts({ server: "leaf" });
		const answer = (n) => say("server", [finding("server.listener", "dns.example.com", { values: { n } })]);
		const told = (type, from) =>
			t.hostEvents
				.slice(from)
				.filter((sent) => sent.payload?.event === "data:changed" && sent.payload.payload?.type === type)
				.map((sent) => sent.payload.payload.ids);
		answer(1);
		t = await compose({ roots });
		await round();
		await t.actions.idle();
		expect(told("health", 0), "the checks").toEqual([["health"]]);
		const [{ id, rowVersion }] = await list();
		const from = t.hostEvents.length;
		answer(2);
		await round();
		await t.actions.idle();
		expect(told("health-finding", from), "the finding").toEqual([[id]]);
		expect((await list())[0], "without a write").toMatchObject({ id, rowVersion, values: { n: 2 } });
	});

	it("row 28: switched off during a round and on again, the old round writes nothing", async () => {
		const { roots } = writeParts({ server: "leaf" });
		const a = finding("server.listener", "a.example.com");
		const b = finding("server.listener", "b.example.com");
		say("server", [a]);
		t = await compose({ roots });
		await round();
		const [{ id: kept }] = await list();
		const extension = (await t.commands()).find((command) => command.id === "health.list").extension;

		const held = Promise.withResolvers();
		const entered = Promise.withResolvers();
		let calls = 0;
		say("server", () => {
			if (++calls > 1) return [a, b];
			entered.resolve();
			return held.promise;
		});
		// The reader's limit on a part's answer (2000 ms) does not run out here: an old round that gave up would have
		// nothing new to write, and this row would prove nothing.
		const real = globalThis.setTimeout;
		let limits = 0;
		const timers = vi.spyOn(globalThis, "setTimeout").mockImplementation((fn, ms, ...args) => {
			if (ms !== 2000) return real(fn, ms, ...args);
			limits++;
			return real(() => {}, 2 ** 30);
		});
		try {
			later(10_000);
			const old = t.scheduler.run(JOB);
			await entered.promise;
			await t.setEnabled(extension, false);
			await t.setEnabled(extension, true);
			expect(t.scheduler.list().filter((name) => name === JOB)).toHaveLength(1);
			await round();
			held.resolve([a, b]);
			await old;
		} finally {
			timers.mockRestore();
		}
		expect(limits, "the reader's limit was held back").toBeGreaterThan(0);
		await round();
		expect(rows(t).map((r) => r.data.subject).sort(), "one row per finding").toEqual(["a.example.com", "b.example.com"]);
		expect((await list()).map((item) => item.id)).toContain(kept);
	});
});
