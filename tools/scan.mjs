import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const ROOT = process.argv[2];
const FILES = [];
async function walk(dir) {
	for (const e of await readdir(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) await walk(p);
		else FILES.push(p);
	}
}
await walk(ROOT);
const pats = process.argv.slice(3).map((s) => new RegExp(s, "i"));
const hits = [];
for (const f of FILES) {
	if ((await stat(f)).size > 5_000_000) continue;
	const c = await readFile(f, "utf8");
	c.split("\n").forEach((line, i) => {
		if (pats.some((p) => p.test(line)))
			hits.push(`${f.slice(ROOT.length + 1)}:${i + 1} ${line.trim().slice(0, 260)}`);
	});
}
console.log(hits.slice(0, 60).join("\n") || "(no hits)");
console.log("HITS=" + hits.length);
