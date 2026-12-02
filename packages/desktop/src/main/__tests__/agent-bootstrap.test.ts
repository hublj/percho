import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { seedAgentDirectory } from "../../main/agent-bootstrap";

let seed: string;
let target: string;

const slash = (s: string) => s.split(sep).join("/");
const created = async () =>
	(await seedAgentDirectory(seed, target)).created.map(slash);

/** 只列出 target 下的普通文件（相对路径，POSIX 分隔符），忽略 .disabled 开关本身 */
async function list(): Promise<string[]> {
	const walk = async (dir: string): Promise<string[]> => {
		const files: string[] = [];
		for (const entry of await readdir(dir, { withFileTypes: true })) {
			if (entry.isDirectory()) files.push(...(await walk(join(dir, entry.name))));
			else if (!entry.name.endsWith(".disabled"))
				files.push(slash(join(dir, entry.name).slice(dir.length + 1)));
		}
		return files.sort();
	};
	return walk(target);
}

beforeEach(async () => {
	seed = await mkdtemp(join(tmpdir(), "agent-bootstrap-src-"));
	target = await mkdtemp(join(tmpdir(), "agent-bootstrap-dst-"));
});

afterEach(async () => {
	await rm(seed, { recursive: true, force: true });
	await rm(target, { recursive: true, force: true });
});

const nested = async (map: Record<string, string>): Promise<void> => {
	for (const [relative, content] of Object.entries(map)) {
		const path = join(seed, ...relative.split("/"));
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, content);
	}
};

describe("seedAgentDirectory", () => {
	it("copies a flat file with its content", async () => {
		await nested({ "SYSTEM.md": "hello" });
		expect(await created()).toEqual(["SYSTEM.md"]);
		expect(await readFile(join(target, "SYSTEM.md"), "utf8")).toBe("hello");
	});

	it("creates nested directories and sorts by relative path", async () => {
		await nested({ "agents/b.md": "b", "agents/a.md": "a", "top.md": "t" });
		expect(await created()).toEqual(["agents/a.md", "agents/b.md", "top.md"]);
		expect((await stat(join(target, "agents", "b.md"))).isFile()).toBe(true);
	});

	it("never overwrites an existing target file", async () => {
		await nested({ "SYSTEM.md": "seed" });
		await writeFile(join(target, "SYSTEM.md"), "mine");
		expect(await created()).toEqual([]);
		expect(await readFile(join(target, "SYSTEM.md"), "utf8")).toBe("mine");
	});

	it("honors a sibling <name>.disabled opt-out without creating the file", async () => {
		await nested({ "SYSTEM.md": "seed", "agents/xueer.md": "xueer" });
		await writeFile(join(target, "SYSTEM.md.disabled"), "");
		expect(await created()).toEqual(["agents/xueer.md"]);
		expect((await list()).includes("SYSTEM.md")).toBe(false);
	});

	it("reports seedDirMissing when the source is absent", async () => {
		const report = await seedAgentDirectory(join(seed, "no-such-dir"), target);
		expect(report).toEqual({ created: [], skipped: [], seedDirMissing: true });
	});

	it("skips .disabled opt-out switches themselves but seeds siblings", async () => {
		await nested({ "SYSTEM.md": "seed", "SYSTEM.md.disabled": "off", "agents/xueer.md": "xueer" });
		// 默认字节序下 `SYSTEM.md` 排在 `agents/` 前（大写字母码点小于小写）
		expect(await created()).toEqual(["SYSTEM.md", "agents/xueer.md"]);
		expect((await list()).includes("SYSTEM.md.disabled")).toBe(false);
	});
});
