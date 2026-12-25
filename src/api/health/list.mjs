/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/api/health/list.mjs
 *	@Date: 2026-12-24T02:11:34-08:00 (1798107094)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:11:34-08:00 (1798107094)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/* The findings a page shows, with what the caller may do. Nothing is announced when an `until` passes, so a page asks `acknowledged` again with its own clock. */

import { self } from "@cldmv/rummage/runtime";
import { listed } from "../../lib/listed.mjs";
import { keeper } from "../../lib/state.mjs";

/** @param {{ codes?: string[], ids?: string[], days?: number }} [filter] */
export async function list(filter) {
	await self.host.permissions.require("digby.health.view", "health.list");
	const rows = await self.host.records.query("health-finding");
	const rights = {
		acknowledge: await self.host.permissions.allows("digby.health.acknowledge"),
		administrator: await self.host.admin.allowed(),
		edit: await self.host.edit.allowed()
	};
	const answer = listed(filter, { rows, memory: keeper().now(), now: Date.now(), rights });
	if (answer.refused) throw self.host.errors.answer("invalid-field", `health.list: '${answer.refused}' is not a usable filter`, { field: answer.refused });
	return answer.findings;
}
