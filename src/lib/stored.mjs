/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/stored.mjs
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
 * What of an occurrence is stored, and whether a stored row can be used.
 */

import { readDate, WEIGHTS } from "./entry.mjs";
import { partOf } from "./parts.mjs";

/** The only module whose writes to the record are accepted. */
export const OWNER = "@cldmv/digby-ext-health";

const isText = (value) => value === null || typeof value === "string";
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isDate = (value) => readDate(value) !== null;

/**
 * The fields a round writes. `acknowledged` and `closed` are not among them, so a round can never undo what a person did.
 * The one exception is the keeper's, when it creates a record: see `inherited`.
 * `part`, `seen`, `below` and `unchecked` are not stored either: their absence is how `track` knows it is a restart.
 */
export function toFields(occurrence) {
	const { code, subject, held, since, ended, falls, reason, values, link } = occurrence;
	return {
		code,
		subject,
		held: { weight: held.weight, since: held.since },
		since,
		ended,
		falls: [...(falls ?? [])],
		reason: reason ?? null,
		values: values ?? null,
		link: link ?? null
	};
}

/**
 * A stored row as `{ occurrence, acknowledged, closed }`, or null for one that can't be used. It never throws. Not read
 * with `entry`: that limits a text in `values` to 500 characters, and a deployment problem's reason may be longer.
 */
export function fromRow(row) {
	if (!isObject(row)) return null;
	const { id, code, subject, held, since, ended, falls, reason, values, link } = row;
	if (typeof code !== "string" || !code.includes(".")) return null;
	if (typeof subject !== "string" || subject === "") return null;
	if (!isObject(held) || !WEIGHTS.includes(held.weight) || !isDate(held.since)) return null;
	if (!isDate(since)) return null;
	if (ended !== null && !isDate(ended)) return null;
	if (!Array.isArray(falls) || !falls.every(isDate)) return null;
	if (!isText(reason) || !isText(link)) return null;
	if (values !== null && !isObject(values)) return null;
	const occurrence = {
		id,
		part: partOf(code),
		code,
		subject,
		held: { weight: held.weight, since: held.since },
		since,
		ended,
		falls: [...falls],
		reason,
		values,
		link,
		unchecked: null
	};
	return { occurrence, acknowledged: row.acknowledged ?? null, closed: row.closed ?? null };
}

/** The fields of a row that is about to be removed: rummage keeps an older version of a removed record. */
export const emptied = () => ({ subject: null, reason: null, values: null, link: null, acknowledged: null, closed: null });
