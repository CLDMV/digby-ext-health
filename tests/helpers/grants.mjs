/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/helpers/grants.mjs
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
 * A grant provider whose grants a test sets and takes away while the host runs.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { linkRuntime, RUNTIME_IMPORT } from "@cldmv/rummage/testing";

export const VIEW = "digby.health.view";
export const ACKNOWLEDGE = "digby.health.acknowledge";

/** Who holds what from now on, by subject. */
export const grant = (grants) => (globalThis.digbyHealthGrants = grants);

/** The stand-in, under the name the host of `compose` asks. */
export function writeGrants(dir) {
	const root = path.join(dir, "grants");
	linkRuntime(dir);
	const files = {
		"package.json": JSON.stringify({ name: "@cldmv/digby-ext-roles", version: "1.0.0", type: "module", private: true, main: "./src/api/roles/roles.mjs" }),
		"rummage.manifest.mjs": `export default ${JSON.stringify({ protocol: { version: "1.0" }, i18n: { prefix: "roles" }, callers: { holds: ["@cldmv/rummage/host"] } })};\n`,
		"src/api/roles/roles.mjs": `import { self } from ${RUNTIME_IMPORT};\nexport const holds = (id) => globalThis.digbyHealthGrants?.[self.host.caller()?.sub]?.includes(id) ?? false;\nexport function activate() {\n\tself.host.permissions.grant.register("roles.holds");\n}\nexport function deactivate() {}\n`
	};
	for (const [name, body] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		writeFileSync(path.join(root, name), body);
	}
	return root;
}
