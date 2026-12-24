/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/compose-records.test.vitest.mjs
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

/* The stored finding: what a person does to it, who may write it, and what is left of it. */

import { writeFileSync } from "node:fs";
import path from "node:path";
import { _resetAdminRaise } from "@cldmv/rummage/admin-raise";
import { scratchDir } from "@cldmv/rummage/testing";
import { UUID } from "@cldmv/rummage/uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANN, compose, DAY, finding, JOB, MINUTE, NOW, person, rows, say, silence, writeOther, writeParts } from "./helpers/parts.mjs";

let t = null;

beforeEach(() => {
	// Without real intervals the job runs only when a test runs it.
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	silence();
	_resetAdminRaise();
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
const apply = (mutation, identity = ANN) => t.as(identity).invoke("records.apply", { recordType: "health-finding", ...mutation });
const restart = async (options) => {
	await t.close();
	_resetAdminRaise();
	t = await compose(options);
};
const stored = (id) => rows(t).find((r) => r.id === id);

describe("the stored finding", () => {
	it("row 23: an acknowledgement from a device stays through rounds and a restart", async () => {
		const { roots } = writeParts({ server: "leaf" });
		const data = scratchDir("health-data-");
		say("server", [finding("server.listener", "dns.example.com")]);
		t = await compose({ roots, data, queue: true });
		await round();
		const [{ id }] = await list();
		const c = await t.data({ identity: ANN, namespace: "digby.health" });
		c.data.register("health-finding", { command: "health.list" });
		const records = c.data.records("health-finding");
		// What the server made of the change, as the device is told.
		const answered = Promise.withResolvers();
		c.actions.on(({ kind, entry }) => {
			if (kind === "action" && entry.state !== "queued") answered.resolve(entry.state);
		});
		const until = (days) => new Date(Date.parse(NOW) + days * DAY).toISOString();

		await records.intent("acknowledge", id, { reason: "known", until: until(2) });
		expect(await answered.promise).toBe("committed");
		expect(stored(id).data.acknowledged).toEqual({ reason: "known", until: until(2), by: "p_ada", weight: "risk" });
		// Worse now, so the round writes the record; the acknowledgement stays and no longer counts.
		say("server", [finding("server.listener", "dns.example.com", { weight: "outage" })]);
		await round();
		c.dispose();
		await restart({ roots, data, queue: true });
		await round();
		expect(stored(id).data.acknowledged, "after a round and a restart").toMatchObject({ until: until(2) });
		expect((await list())[0]).toMatchObject({ id, counts: false });

		await apply({ op: "intent", intent: "acknowledge", id, args: { reason: "still known", until: until(3) } });
		expect(stored(id).data.acknowledged).toMatchObject({ reason: "still known", until: until(3) });
		await expect(apply({ op: "intent", intent: "acknowledge", id, args: { reason: " ", until: until(3) } })).rejects.toMatchObject({ code: "invalid-field" });
		await apply({ op: "intent", intent: "acknowledge", id, args: { until: null } });
		expect(stored(id).data.acknowledged).toBeNull();

		say("server", []);
		await round();
		await round(11 * MINUTE);
		await expect(apply({ op: "intent", intent: "acknowledge", id, args: { reason: "known", until: until(3) } })).rejects.toMatchObject({ code: "invalid-transition" });
	});

	it("row 24: nobody but health itself writes a finding", async () => {
		const { dir, roots } = writeParts({ server: "leaf" });
		say("server", [finding("server.listener", "dns.example.com")]);
		t = await compose({ roots, others: [writeOther(dir)] });
		await round();
		const [{ id }] = await list();
		const before = rows(t);
		const fields = { ...before[0].data, subject: "other.example.com" };
		const denied = { code: "PERMISSION_DENIED" };
		const writes = [
			{ recordType: "health-finding", op: "update", id, fields: { subject: "other.example.com" } },
			{ recordType: "health-finding", op: "create", id: UUID.TB().toString(), fields },
			{ recordType: "health-finding", op: "delete", id }
		];
		for (const mutation of writes) {
			// Only `other.client` arrives with an empty `by.module`; a command comes as the host's own module.
			for (const command of ["records.apply", "other.write", "other.invoke", "other.client"]) {
				await expect(t.as(ANN).invoke(command, mutation), `${command} ${mutation.op}`).rejects.toMatchObject(denied);
			}
		}
		expect(rows(t)).toEqual(before);
	});

	it("row 25: only an administrator closes a deployment problem, also one rummage no longer knows", async () => {
		const { roots } = writeParts({ server: "leaf" });
		say("server", [finding("server.listener", "dns.example.com")]);
		const data = scratchDir("health-data-");
		const raise = (id) => writeFileSync(path.join(data, "admin-raise.json"), JSON.stringify([{ id, kind: "deploy", reason: "rolled back", at: NOW }]));
		const close = (id, identity) => apply({ op: "intent", intent: "close", id }, identity);
		const problem = async () => (await list()).find((item) => item.code === "app.deploy");

		raise("deploy-1");
		t = await compose({ roots, data });
		await round();
		const first = (await problem()).id;
		await expect(close(first, person("bob")), "without the right").rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		await expect(close(first, { ...ANN, mcp: { connectionId: "c1", client: "example" } }), "an AI connection").rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		await round();
		expect((await problem()).ended, "still open").toBeNull();
		expect(stored(first).data.closed ?? null).toBeNull();
		const other = (await list()).find((item) => item.code === "server.listener").id;
		await expect(close(other, ANN)).rejects.toMatchObject({ code: "invalid-transition" });
		await close(first, ANN);
		expect(stored(first).data.closed).toMatchObject({ by: "p_ada" });
		await round();
		expect((await problem()).ended, "over").not.toBeNull();

		await t.close();
		_resetAdminRaise();
		raise("deploy-2");
		t = await compose({ roots, data });
		await round();
		const second = (await list()).find((item) => item.code === "app.deploy" && item.ended === null).id;
		await restart({ roots, data });
		await round();
		expect((await list()).find((item) => item.id === second).ended, "kept after the restart").toBeNull();
		await close(second, ANN);
		await round();
		expect((await list()).find((item) => item.id === second).ended).not.toBeNull();
	});

	it("row 26: a damaged row is left as it is and stops nothing", async () => {
		const { roots } = writeParts({ server: "leaf" });
		const data = scratchDir("health-data-");
		const a = finding("server.listener", "a.example.com");
		const b = finding("server.listener", "b.example.com");
		say("server", [a, b]);
		t = await compose({ roots, data });
		await round();
		const damaged = (await list()).find((item) => item.subject === "a.example.com").id;
		await restart({ roots, data });
		const text = JSON.stringify({ ...stored(damaged).data, falls: "damaged" });
		t.storage.raw.prepare("update store__records set data = ? where record_type = 'health-finding' and id = ?").run(text, damaged);
		say("server", [b]);
		await round();
		await round();
		const checks = await t.as(ANN).invoke("health.checks");
		expect(checks.unreadable).toBe(1);
		expect((await list()).map((item) => item.subject)).toEqual(["b.example.com"]);
		say("server", [b, finding("server.listener", "c.example.com")]);
		await round();
		expect((await list()).map((item) => item.subject).sort(), "rounds go on").toEqual(["b.example.com", "c.example.com"]);
		expect(stored(damaged).text).toBe(text);
	});

	it("row 27: after 90 days no name is left, in the row or in its history", async () => {
		const { roots } = writeParts({ server: "leaf" });
		const data = scratchDir("health-data-");
		const address = "10.0.10.7";
		const reason = "bind-refused";
		const one = (name) => finding("server.listener", `${name} ${address}`, { reason, values: { address } });
		say("server", [one("a"), one("b")]);
		t = await compose({ roots, data });
		await round();
		const ids = (await list()).map((item) => item.id);
		say("server", []);
		await round();
		await round(11 * MINUTE);
		const [usable, unusable] = ids;
		await restart({ roots, data });
		t.storage.raw
			.prepare("update store__records set data = ? where record_type = 'health-finding' and id = ?")
			.run(JSON.stringify({ ...stored(unusable).data, falls: "damaged" }), unusable);
		const versions = (id) => t.storage.raw.prepare("select data from store__versions where record_id = ?").all(id).map((v) => v.data);
		expect(versions(usable).join(""), "the history holds it before").toContain(address);

		await round(91 * DAY);
		expect((await list({ days: 90 })).map((item) => item.id)).not.toContain(usable);
		for (const id of [usable, unusable]) {
			expect(stored(id).removed, id).toBe(true);
			for (const text of [stored(id).text, ...versions(id)]) {
				expect(text).not.toContain(address);
				expect(text).not.toContain(reason);
			}
		}
	});
});
