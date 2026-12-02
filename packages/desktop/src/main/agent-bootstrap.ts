import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/**
 * 首次启动时，把随包分发的 agent 目录骨架（resources/agent-bootstrap/）复制进
 * PI_CODING_AGENT_DIR。**纯文件逻辑**，不 import electron，便于单测。
 *
 * 为什么存在：全新机器装完 Percho 后 <agent-dir> 是空的——没有 SYSTEM.md
 * （全局系统提示词）、没有 agents/*.md（pi-subagents 自定义 subagent）、
 * 也没有 package.json（扩展声明）。本文件把这些种子补上。
 *
 * 约定（见 resources/agent-bootstrap/README.md）：
 * - 目标文件已存在 → 跳过（用户改过的不碰）；
 * - 目标缺失但同目录有 `<文件名>.disabled` → 用户主动停用，同样跳过；
 * - 种子树是纯文本小文件集，不含 node_modules：扩展由 package.json 声明，
 *   pi-subagents 本体由 pi 走 npm 安装。
 */

export const AGENT_SEED_MARKER = ".percho-agent-seed.json";
export const AGENT_SEED_VERSION = 1;

export interface AgentSeedReport {
	/** 本次新建的文件（相对 agent 目录，POSIX 分隔符） */
	created: string[];
	/** 已存在或已停用，未改动 */
	skipped: string[];
	/** 源目录缺失：什么都没做（不算失败） */
	seedDirMissing: boolean;
}

async function exists(path: string): Promise<boolean> {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

/** 递归列出种子目录的普通文件（相对 POSIX 路径），跳过 `.disabled` 开关文件本身。 */
/** 递归列出种子目录的普通文件（相对 POSIX 路径），跳过 `.disabled` 开关文件本身。 */
async function listSeedFiles(dir: string, prefix = ""): Promise<string[]> {
	let entries;
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
	const files: string[] = [];
	for (const entry of entries) {
		const name = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) {
			for (const nested of await listSeedFiles(join(dir, entry.name), name)) files.push(nested);
		} else if (entry.isFile() && !entry.name.endsWith(".disabled")) {
			files.push(name);
		}
	}
	return files.sort();
}

/**
 * @param source 种子目录（打包态：resourcesPath/agent-bootstrap；开发态：仓库内同名目录）
 * @param agentDir PI_CODING_AGENT_DIR（按需建父目录）
 */
export async function seedAgentDirectory(source: string, agentDir: string): Promise<AgentSeedReport> {
	const report: AgentSeedReport = { created: [], skipped: [], seedDirMissing: false };
	const files = await listSeedFiles(source);
	if (files.length === 0) {
		report.seedDirMissing = !(await exists(source));
		return report;
	}
	for (const relative of files) {
		const parts = relative.split("/");
		const name = parts.at(-1) as string;
		const from = join(source, ...parts);
		const to = join(agentDir, ...parts);
		// 已存在，或用户显式停用（同目录 `<名>.disabled`）→ 跳过
		if (await exists(to) || (await exists(join(dirname(to), `${name}.disabled`)))) {
			report.skipped.push(relative);
			continue;
		}
		await mkdir(dirname(to), { recursive: true });
		await writeFile(to, await readFile(from));
		report.created.push(relative);
	}
	return report;
}

/** 打包态且本次应用版本已跑过种子 → 无需重复。 */
export async function agentSeedUpToDate(agentDir: string, version: string): Promise<boolean> {
	try {
		const stamp = JSON.parse(await readFile(join(agentDir, AGENT_SEED_MARKER), "utf-8")) as {
			appVersion?: string;
		};
		return stamp.appVersion === version;
	} catch {
		return false;
	}
}

/** 记录本次已跑过（后续同版本启动不重扫）。 */
export async function markAgentSeed(agentDir: string, version: string): Promise<void> {
	await writeFile(
		join(agentDir, AGENT_SEED_MARKER),
		`${JSON.stringify({
			version: AGENT_SEED_VERSION,
			appVersion: version,
			seededAt: new Date().toISOString(),
		}, null, 2)}\n`,
	);
}
