/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/changes.mjs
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
 * What became of the changes the page sent: what the server didn't take, and which findings are being closed. It lives
 * longer than one visit of the page, because an answer can come after the person has left it.
 */

export function createChanges() {
	const refusals = new Map();
	const closing = new Set();
	const watchers = new Set();
	return {
		/** A change is on its way: what was said about the one before it no longer counts. */
		sending(name, id) {
			refusals.delete(id);
			if (name === "close") closing.add(id);
		},
		/** A close was sent and not refused: sending it again could only be refused. */
		closing: (id) => closing.has(id),
		refused(id, message) {
			closing.delete(id);
			refusals.set(id, message);
			for (const watcher of watchers) watcher();
		},
		/** The server took a change, also one that rummage sent again: what was refused before no longer counts. */
		taken(id) {
			if (!refusals.delete(id)) return;
			for (const watcher of watchers) watcher();
		},
		refusal: (id) => refusals.get(id),
		/** @returns {() => void} stops watching */
		watch(watcher) {
			watchers.add(watcher);
			return () => watchers.delete(watcher);
		}
	};
}
