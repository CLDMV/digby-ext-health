/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/meanwhile.mjs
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

/*
 * What has happened to a finding since the form for it was opened, as far as the person has to hear of it.
 */

import { counts, networks, uncovered } from "./acknowledged.mjs";
import { rank } from "./entry.mjs";

const FIELDS = ["reason", "until", "by", "weight"];

/** The addresses that joined since the form was opened: saving what was shown then wouldn't cover them. */
export const joined = (opened, current) => uncovered(current.values?.addresses, networks(opened.values?.addresses ?? []));

/**
 * @param {object} opened - the finding, as `health.list` gave it when the form was opened
 * @param {object|undefined} current - the same finding now; undefined if the list no longer has it
 * @param {number} now - milliseconds
 * @returns {("lost"|"over"|"worse"|"joined"|"taken")[]} `lost`: the list has it no more, as when the right to see it was taken
 *   away, which says nothing about how it stands. `taken`: an acknowledgement that counts was made in the meantime
 */
export function meanwhile(opened, current, now) {
	if (!current) return ["lost"];
	if (current.ended !== null) return ["over"];
	const happened = [];
	if (rank(current.weight) > rank(opened.weight)) happened.push("worse");
	if (joined(opened, current).length > 0) happened.push("joined");
	if (counts(current, now) && FIELDS.some((field) => current.acknowledged[field] !== opened.acknowledged?.[field])) happened.push("taken");
	return happened;
}
