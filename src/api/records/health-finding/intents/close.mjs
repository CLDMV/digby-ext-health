/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/api/records/health-finding/intents/close.mjs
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

/* An administrator closes a deployment problem. */

import { self } from "@cldmv/rummage/runtime";
import { closes } from "../../../../lib/may.mjs";
import { keeper, savedBy } from "../../../../lib/state.mjs";

/** @param {object} finding - the stored record */
export async function close(finding) {
	if (!closes(finding) || finding.ended !== null) {
		throw self.host.errors.answer("invalid-transition", "only an open deployment problem can be closed");
	}
	// rummage checks here that the caller may. `false` only says it no longer knows the problem, as after a restart.
	await self.host.problems.resolve({ id: finding.subject });
	const closed = { at: new Date().toISOString(), by: self.host.caller()?.sub ?? null };
	await self.host.records.apply({ recordType: "health-finding", op: "update", id: finding.id, fields: { closed } });
	// With no keeper running, the next start reads `closed` from the row.
	savedBy(self.host.actions.afterCommit)(() => keeper()?.close(finding.subject, closed.at));
}
