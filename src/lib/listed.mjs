/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/listed.mjs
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

/*
 * Which findings a caller sees, with what. For every occurrence memory has, memory counts: values change without a write,
 * and one whose end couldn't be saved yet is over all the same. From the stored row come only `rowVersion` and
 * `acknowledged`. One that isn't stored is listed too. With each comes what the caller may do with it.
 */

import { acknowledged } from "./acknowledged.mjs";
import { causeOf } from "./cause.mjs";
import { inOrder } from "./entry.mjs";
import { may } from "./may.mjs";
import { fromRow } from "./stored.mjs";

const DAY = 24 * 60 * 60_000;
const DAYS = 7;
const MOST_DAYS = 90;

const isTexts = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");

const FILTERS = {
	codes: isTexts,
	ids: isTexts,
	days: (value) => typeof value === "number" && value >= 0 && value <= MOST_DAYS
};

/** The name of the first wrong part of a filter, or null. */
function wrong(filter) {
	if (typeof filter !== "object" || Array.isArray(filter)) return "filter";
	const key = Object.keys(filter).find((name) => filter[name] !== undefined && !(Object.hasOwn(FILTERS, name) && FILTERS[name](filter[name])));
	return key ?? null;
}

const order = (a, b) => inOrder({ ...a, weight: a.held.weight }, { ...b, weight: b.held.weight });

/**
 * @param {{ codes?: string[], ids?: string[], days?: number }|null|undefined} filter - `days` is for ended ones
 * @param {object} context
 * @param {object[]} context.rows - the live stored rows
 * @param {{ open: object[], ended: object[] }|null} context.memory - the keeper's `now()`
 * @param {number} context.now - milliseconds
 * @param {{ acknowledge: boolean, administrator: boolean, edit: boolean }} [context.rights] - the caller's; without
 *   them nothing may be done
 * @returns {{ findings: object[] }|{ refused: string }} `counts` says whether the acknowledgement counts at `now`.
 *   Nothing is announced when an `until` passes, so a page asks `acknowledged` again with its own clock
 */
export function listed(filter, { rows, memory, now, rights }) {
	const asked = filter ?? {};
	const refused = wrong(asked);
	if (refused) return { refused };
	const { codes, ids, days = DAYS } = asked;

	const found = new Map();
	for (const row of rows) {
		const read = fromRow(row);
		if (read) found.set(row.id, { occurrence: read.occurrence, rowVersion: row.rowVersion, acknowledged: read.acknowledged });
	}
	const kept = new Map(rows.map((row) => [row.id, row]));
	for (const occurrence of [...(memory?.open ?? []), ...(memory?.ended ?? [])]) {
		const row = kept.get(occurrence.id);
		found.set(occurrence.id, { occurrence, rowVersion: row?.rowVersion, acknowledged: row?.acknowledged ?? null });
	}

	const all = [...found.values()];
	const open = all.map((item) => item.occurrence).filter((occurrence) => occurrence.ended === null);
	const wanted = all.filter(
		({ occurrence }) =>
			(occurrence.ended === null || now - Date.parse(occurrence.ended) <= days * DAY) &&
			(codes === undefined || codes.includes(occurrence.code)) &&
			(ids === undefined || ids.includes(occurrence.id))
	);
	wanted.sort((a, b) => order(a.occurrence, b.occurrence));

	const findings = wanted.map(({ occurrence, rowVersion, acknowledged: given }) => {
		const { id, part, code, subject, held, since, ended, reason, values, link, seen, unchecked } = occurrence;
		return {
			id,
			...(rowVersion === undefined ? {} : { rowVersion }),
			part,
			code,
			subject,
			weight: held.weight,
			since,
			ended,
			reason,
			values,
			link,
			seen: seen ?? null,
			unchecked,
			cause: causeOf(occurrence, open)?.id ?? null,
			acknowledged: given,
			counts: acknowledged({ held, values, acknowledged: given }, now),
			may: may({ finding: { code, ended }, stored: rowVersion !== undefined, rights })
		};
	});
	return { findings };
}
