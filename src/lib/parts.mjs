/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/parts.mjs
 *	@Date: 2026-12-24T00:38:53-08:00 (1798101533)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T00:38:53-08:00 (1798101533)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * Which parts health asks, and which of them are always in the app. `app` (what rummage reports about itself) and
 * `health` are parts too, but nobody is asked for them.
 */

const asked = (name, always) => Object.freeze({ name, owner: `@cldmv/digby-ext-${name}`, path: `${name}.findings`, always });

export const PARTS = Object.freeze([
	asked("server", true),
	asked("resolver", true),
	asked("zones", true),
	asked("views", true),
	asked("transfer", false),
	asked("networks", false),
	asked("machines", false)
]);

/** The part a code belongs to: the text before the first dot. The only place that takes a code apart. */
export function partOf(code) {
	const dot = code.indexOf(".");
	return dot === -1 ? code : code.slice(0, dot);
}

/** The asked part with this name, or null. */
export function partNamed(name) {
	return PARTS.find((part) => part.name === name) ?? null;
}

/** The asked part this package provides, or null. */
export function partOwnedBy(owner) {
	return PARTS.find((part) => part.owner === owner) ?? null;
}
