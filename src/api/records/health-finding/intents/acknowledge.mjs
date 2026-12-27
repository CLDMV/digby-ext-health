/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/api/records/health-finding/intents/acknowledge.mjs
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

/* A person says they know about a finding, until a date. */

import { self } from "@cldmv/rummage/runtime";
import { acknowledgement } from "../../../../lib/acknowledged.mjs";
import { listed } from "../../../../lib/listed.mjs";
import { closes } from "../../../../lib/may.mjs";
import { keeper } from "../../../../lib/state.mjs";

const WHERE = "health-finding.acknowledge";

/**
 * @param {object} finding - the stored record
 * @param {{ reason?: string, until?: string|null, weight?: string, addresses?: string[] }} args - `until: null` takes it
 *   back; `weight` is how serious the finding was when the person saw it, `addresses` those it showed then
 */
export async function acknowledge(finding, args) {
	// Both rights: rummage answers an intent with the whole record.
	await self.host.permissions.require("digby.health.view", WHERE);
	await self.host.permissions.require("digby.health.acknowledge", WHERE);
	if (finding.ended !== null) throw self.host.errors.answer("invalid-transition", "this finding is over");
	if (closes(finding) && args.until !== null) throw self.host.errors.answer("invalid-transition", "a deployment problem is closed by an administrator, not acknowledged");
	const by = self.host.caller()?.sub ?? null;
	const now = Date.now();
	// What `health.list` shows: the row isn't written when only the addresses change.
	const [shown] = listed({ ids: [finding.id] }, { rows: [finding], memory: keeper()?.now() ?? null, now }).findings;
	const made = acknowledgement(args, { now, weight: finding.held.weight, by, addresses: shown?.values?.addresses });
	if (made?.refused) throw self.host.errors.answer("invalid-field", `this '${made.refused}' can't be used`, { field: made.refused });
	await self.host.records.apply({ recordType: "health-finding", op: "update", id: finding.id, fields: { acknowledged: made } });
}
