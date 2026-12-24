/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/api/health/run.mjs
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

/* "Run again": one more round now, as the job the timer runs, so never two beside each other. */

import { self } from "@cldmv/rummage/runtime";
import { JOB, keeper } from "../../lib/state.mjs";

export async function run() {
	await self.host.permissions.require("digby.health.view", "health.run");
	await self.host.scheduler.run(JOB);
	return keeper().checks();
}
