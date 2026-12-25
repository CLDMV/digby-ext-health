/**
 *
 *	@Project: @cldmv/digby-ext-health
 *	@Filename: src/view/health/health.mjs
 *	@Date: 2026-12-23T23:47:18-08:00 (1798098438)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T23:47:18-08:00 (1798098438)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/*
 * @cldmv/digby-ext-health — the RENDERER half's root leaf. The presence of src/view/ opts
 * this package into COMPOSED views: rummage mounts this folder on the app's
 * composed api at ext.<app>.health (renderer instance), and the
 * registry consumes this file's manifest/activate/deactivate.
 *
 * THE EXTENT RULE: slothlet's `self` (and the extent-bound context) only
 * dereferences inside a call that entered through the composed api. activate()
 * is such a call — a DOM click / timer / SSE callback later is NOT. So capture
 * what stored closures need HERE: `context.own` is this extension's own
 * composed node, handed over by the registry; leaves called off it
 * re-establish context themselves.
 */

import { resolveAssets } from "@cldmv/rummage/browser";
import { createChanges } from "../../lib/changes.mjs";

export const name = "health";

export const manifest = {
	id: "health",
	displayName: { i18n: { key: "health.displayName" } },
	description: { i18n: { key: "health.description" } },
	version: "0.0.1",
	required: false,
	activationEvents: ["onStartup"],
	contributes: {
		styles: resolveAssets(import.meta.url, ["../../styles/health.css"]),
		views: [{ id: "health.main", title: { i18n: { key: "health.displayName" } }, where: "middle.top" }]
	}
};

export function activate(context) {
	// CAPTURE-AT-ENTRY: the view factory fires from a shell tab/tile click,
	// outside any api-call extent — capture the render leaf now, off ctx.own.
	const render = context.own.main.render;
	const changes = createChanges();
	context.views?.register?.("health.main", (host, mount) => render(host, context, mount, changes));

	// Functions, not `{ command }`: rummage calls a command with the scope as its argument, which `list` refuses. The
	// command is called inside each, which is how `rummage audit reads` knows the data layer.
	context.data.register("health-finding", {
		source: () => globalThis.host.ext.invoke("health.list"),
		byIds: (ids) => globalThis.host.ext.invoke("health.list", { ids })
	});
	// rummage says nothing by itself about a change the server refused while the app has no queue for actions.
	context.data.onEvent(({ kind, type, ids, error }) => {
		if (type !== "health-finding") return;
		if (kind === "write-failed") for (const id of ids) changes.refused(id, error.message);
		if (kind === "applied") for (const id of ids) changes.taken(id);
	});
}

export function deactivate() {}
