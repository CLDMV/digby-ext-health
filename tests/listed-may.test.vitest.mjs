/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/listed-may.test.vitest.mjs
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

/* What `health.list` says each caller may do, and that the intents take what it offers. */

import { _resetAdminRaise } from "@cldmv/rummage/admin-raise";
import { scratchDir } from "@cldmv/rummage/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { raise } from "./helpers/actions.mjs";
import { ACKNOWLEDGE, grant, VIEW, writeGrants } from "./helpers/grants.mjs";
import { ANN, compose, DAY, finding, JOB, NOW, person, say, silence, writeParts } from "./helpers/parts.mjs";

let t = null;

beforeAll(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
	vi.setSystemTime(new Date(NOW));
	silence();
	_resetAdminRaise();
	grant({ p_dave: [VIEW], p_eve: [VIEW, ACKNOWLEDGE] });
	const { dir, roots } = writeParts({ server: "leaf" });
	const data = scratchDir("health-data-");
	raise(data, "deploy-1", "rolled back", NOW);
	say("server", [finding("server.listener", "dns.example.com")]);
	t = await compose({ roots, data, roles: writeGrants(dir) });
	await t.scheduler.run(JOB);
});
afterAll(async () => {
	await t?.close();
	vi.useRealTimers();
});

const offer = { acknowledge: true, close: false, why: null };
const closing = { acknowledge: false, close: true, why: null };
const nothing = { acknowledge: false, close: false, why: null };
const administrator = { acknowledge: false, close: false, why: "administrator" };

const list = async (who) => Object.fromEntries((await t.as(who).invoke("health.list")).map((item) => [item.code, item]));
const intent = (who, id, name, args = {}) => t.as(who).invoke("records.apply", { recordType: "health-finding", op: "intent", intent: name, id, args });
const known = () => ({ reason: "known", until: new Date(Date.parse(NOW) + DAY).toISOString() });

describe("what a caller may do, as the list says it", () => {
	it("row 3: by the caller's own rights, and what is offered is taken", async () => {
		const callers = [
			["an administrator", ANN, offer, closing],
			["somebody who only reads", person("dave"), nothing, administrator],
			["somebody with both rights", person("eve"), offer, administrator],
			["a read-only sign-in", { ...ANN, readOnly: true }, nothing, nothing]
		];
		for (const [what, who, listener, deploy] of callers) {
			const found = await list(who);
			expect(found["server.listener"].may, `${what}: a part's finding`).toEqual(listener);
			expect(found["app.deploy"].may, `${what}: a deployment problem`).toEqual(deploy);
		}
		const found = await list(ANN);
		const [one, two] = [found["server.listener"].id, found["app.deploy"].id];
		const denied = { code: "PERMISSION_DENIED" };
		await expect(intent(person("dave"), one, "acknowledge", known())).rejects.toMatchObject(denied);
		await expect(intent(person("eve"), two, "close")).rejects.toMatchObject(denied);
		for (const who of [ANN, person("eve")]) await expect(intent(who, one, "acknowledge", known())).resolves.toMatchObject({ status: "applied" });
		await expect(intent(ANN, two, "acknowledge", known()), "a deployment problem").rejects.toMatchObject({ code: "invalid-transition" });
		await expect(intent(ANN, two, "acknowledge", { until: null }), "taken back").resolves.toMatchObject({ status: "applied" });
		await expect(intent(ANN, two, "close")).resolves.toMatchObject({ status: "applied" });
	});
});
