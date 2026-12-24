/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/api/health/health.mjs
 *	@Date: 2026-12-23T23:47:18-08:00 (1798098438)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T23:47:18-08:00 (1798098438)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * @cldmv/digby-ext-health — the NODE half's root leaf. The ext-host mounts this package's
 * src/api tree at ext.<app>.health. Here is only the wiring: the keeper gets what it needs, and
 * one job runs its rounds. Every host leaf the job needs is taken here, because `self` isn't
 * there in a stored function.
 */

import { self } from "@cldmv/rummage/runtime";
import { setupSettings } from "@cldmv/rummage/storage";
import { UUID } from "@cldmv/rummage/uuid";
import { settings as _settingsSchema } from "../../../sql/settings.mjs";
import { createKeeper } from "../../lib/keeper.mjs";
import { PARTS } from "../../lib/parts.mjs";
import { createReader } from "../../lib/read.mjs";
import { createReports } from "../../lib/reports.mjs";
import { JOB, keeper, savedBy, setKeeper } from "../../lib/state.mjs";

export const name = "health";

const EVERY = 10_000;
const TYPE = "health-finding";

let job = null;

function after(ms) {
	let timer;
	const done = new Promise((resolve) => (timer = setTimeout(resolve, ms)));
	return { done, cancel: () => clearTimeout(timer) };
}

export function activate(context) {
	// Wire this extension's settings declaration to its storage scope so the
	// sibling leaves at src/api/health/settings/*.mjs can resolve what they
	// validate against + which scope to read/write. Must run before any
	// cross-extension call into our settings leaves.
	setupSettings({ settings: _settingsSchema, scope: context.storage, extId: context.extId });

	const { call } = self.host.callback;
	const { query, get, apply } = self.host.records;
	const { raised } = self.host.problems;
	const { degraded, afterCommit } = self.host.actions;
	const { changed: stateChanged } = self.host.state;
	const { changed: dataChanged } = self.host.data;

	const running = createKeeper({
		// Which extensions aren't in the app isn't known yet, so `installed` never says.
		reader: createReader({ parts: PARTS, call: (owner, path) => call(owner, path), after, installed: () => undefined }),
		reports: createReports({ raised: () => raised(), degraded: () => degraded() }),
		store: {
			all: () => query(TYPE),
			get: (id) => get(TYPE, id),
			write: (items) => apply({ recordType: TYPE, op: "batch", items })
		},
		announce: {
			checks: () => stateChanged("health", { ids: ["health"] }),
			findings: (ids) => dataChanged(TYPE, { ids })
		},
		saved: savedBy(afterCommit),
		id: () => UUID.TB().toString(),
		now: () => Date.now(),
		log: (line) => console.warn(line)
	});
	setKeeper(running);
	job = self.host.scheduler.every(EVERY, () => running.round(), { name: JOB });

	context.commands.register("health.list", self.health.list);
	context.commands.register("health.checks", self.health.checks);
	context.commands.register("health.run", self.health.run);
}

export function deactivate() {
	job?.cancel();
	job = null;
	keeper()?.stop();
	setKeeper(null);
}
