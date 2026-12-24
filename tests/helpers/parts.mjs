/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: tests/helpers/parts.mjs
 *	@Date: 2026-12-24T02:15:30-08:00 (1798107330)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:15:30-08:00 (1798107330)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * The composed suites' setup: stand-in extensions under the parts' package names, whose `findings` answer what a test
 * says, a stand-in that writes as another extension, one that grants permissions, and the host.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { composeTestHost, linkRuntime, RUNTIME_IMPORT, scratchDir } from "@cldmv/rummage/testing";

const req = createRequire(import.meta.url);
const packages = path.join(path.dirname(req.resolve("@cldmv/rummage/package.json")), "packages");

export const HEALTH = "@cldmv/digby-ext-health";
/** One of the app's own packages, so its leaves sit at the root as `roles`; under another name they would be under `ext`. */
const ROLES = "@cldmv/digby-ext-roles";
export const JOB = "digby-ext-health.round";
export const NOW = "2026-12-24T12:00:00.000Z";
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

export const ANN = Object.freeze({ sub: "p_ada", email: "ada@example.com", deviceId: "d_ada", isAdmin: true, roles: [] });
export const person = (name) => Object.freeze({ sub: `p_${name}`, email: `${name}@example.com`, deviceId: `d_${name}`, isAdmin: false, roles: [] });

/** Who holds what among the people who aren't administrators. */
const GRANTS = { p_carol: ["digby.health.acknowledge"], p_dave: ["digby.health.view"] };

const write = (root, files) => {
	for (const [name, body] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		writeFileSync(path.join(root, name), body);
	}
	return root;
};

function standIn(dir, owner, slug, manifest, leaves) {
	const root = path.join(dir, slug);
	linkRuntime(dir);
	return write(root, {
		"package.json": JSON.stringify({ name: owner, version: "1.0.0", type: "module", private: true, main: `./src/api/${slug}/${slug}.mjs` }),
		"rummage.manifest.mjs": `export default ${JSON.stringify({ protocol: { version: "1.0" }, i18n: { prefix: slug }, ...manifest })};\n`,
		...leaves
	});
}

const EMPTY = "export function activate() {}\nexport function deactivate() {}\n";

/** What a stand-in part answers: a list, or a function giving one (or a promise), or "throws". */
export function say(part, answer) {
	(globalThis.digbyHealthSays ??= {})[part] = answer;
}

export const silence = () => (globalThis.digbyHealthSays = {});

/**
 * The stand-ins for the parts. `"leaf"` answers, `"none"` has no `findings`, `"closed"` doesn't open it to health.
 * A part that isn't named isn't composed.
 */
export function writeParts(parts) {
	const dir = scratchDir("health-parts-");
	const roots = Object.entries(parts).map(([part, kind]) => {
		const leaves = { [`src/api/${part}/${part}.mjs`]: EMPTY };
		if (kind !== "none") {
			leaves[`src/api/${part}/findings.mjs`] =
				`export function findings() {\n\tconst answer = globalThis.digbyHealthSays?.[${JSON.stringify(part)}] ?? [];\n\tif (answer === "throws") throw new Error("broken");\n\treturn typeof answer === "function" ? answer() : answer;\n}\n`;
		}
		// rummage starts no host on which `callers` names a leaf that isn't there.
		const manifest = kind === "leaf" ? { callers: { findings: [HEALTH] } } : {};
		return standIn(dir, `@cldmv/digby-ext-${part}`, part, manifest, leaves);
	});
	return { dir, roots };
}

/** Another extension that writes a finding: as its own code, by the command, and as the person's own client. */
export function writeOther(dir) {
	return standIn(dir, "@cldmv/acme-ext-other", "other", {}, {
		"src/api/other/other.mjs": `import { self } from ${RUNTIME_IMPORT};\nexport function activate(ctx) {\n\tctx.commands.register("other.write", (m) => self.host.records.apply(m));\n\tctx.commands.register("other.invoke", (m) => ctx.commands.invoke("records.apply", m));\n\tctx.commands.register("other.client", (m) => self.host.records.client.apply(m));\n}\nexport function deactivate() {}\n`
	});
}

/** The app's grant provider: who holds which permission. */
export function writeRoles(dir) {
	return standIn(dir, ROLES, "roles", { callers: { holds: ["@cldmv/rummage/host"] } }, {
		"src/api/roles/roles.mjs": `import { self } from ${RUNTIME_IMPORT};\nconst GRANTS = ${JSON.stringify(GRANTS)};\nexport const holds = (id) => GRANTS[self.host.caller()?.sub]?.includes(id) ?? false;\nexport function activate() {\n\tself.host.permissions.grant.register("roles.holds");\n}\nexport function deactivate() {}\n`
	});
}

/** The host with health, the store and the stand-ins. `data` keeps the database for a second host. */
export function compose({ roots, data, roles, others = [], queue = false }) {
	return composeTestHost({
		ext: new URL("../..", import.meta.url),
		packages: [path.join(packages, "rummage-ext-store"), path.join(packages, "rummage-ext-store-driver-sqlite"), ...roots, ...others, ...(roles ? [roles] : [])],
		app: "digby",
		store: "sqlite",
		actions: { observe: true, transactions: true, effects: true, ...(queue ? { queue: true } : {}) },
		...(data ? { storage: { dir: data } } : {}),
		...(roles ? { callbacks: { "@cldmv/rummage": { "permissions.grant": ROLES } } } : {})
	});
}

/** A finding as a part reports it. */
export const finding = (code, subject, more = {}) => ({ code, subject, weight: "risk", since: "2026-12-24T11:00:00.000Z", ...more });

/** Every row of the finding records as the database holds it, removed ones too. */
export function rows(t) {
	return t.storage.raw
		.prepare("select id, data, deleted_at, row_version from store__records where record_type = 'health-finding' order by id")
		.all()
		.map((r) => ({ id: r.id, removed: r.deleted_at !== null, version: r.row_version, data: JSON.parse(r.data), text: r.data }));
}
