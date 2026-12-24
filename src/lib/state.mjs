/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/lib/state.mjs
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
 * The running keeper, for the leaves. `src/lib/` lives as long as the process, so `activate` sets a new one and
 * `deactivate` takes it away.
 */

/** The name of the job that runs the rounds. */
export const JOB = "digby-ext-health.round";

let running = null;

export const keeper = () => running;

export function setKeeper(next) {
	running = next;
}

/** Calls `fn` once the open action is saved, never if it is taken back; outside an action at once. */
export const savedBy = (afterCommit) => (fn) => {
	if (!afterCommit(fn)) fn();
};
