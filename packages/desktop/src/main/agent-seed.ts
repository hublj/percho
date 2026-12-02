import { join } from "node:path";
import { createLogger } from "@percho/backend";
import { app } from "electron";
import { releaseChannel } from "./app-identity";
import { agentSeedUpToDate, markAgentSeed, seedAgentDirectory } from "./agent-bootstrap";

const log = createLogger("agent-seed");

/** 种子目录：打包态 = resourcesPath/agent-bootstrap（extraResources 镜像），开发态 = packages/desktop/resources/agent-bootstrap */
function agentBootstrapSource(): string {
	return app.isPackaged
		? join(process.resourcesPath, "agent-bootstrap")
		: join(__dirname, "../../resources/agent-bootstrap");
}

/**
 * 启动时把随包分发的 agent 目录骨架补进 <agent-dir>——在 path-policy 选定目标、
 * PI_CODING_AGENT_DIR 生效后调用（新目录与已存在目录都过一遍）。
 * 只做新增、绝不覆盖用户已有文件；幂等（同应用版本已跑过则直接返回）；任一步失败只告警不致命。
 */
export async function ensureAgentBootstrap(agentDir: string): Promise<void> {
	const version = app.getVersion();
	if (releaseChannel === "stable" && app.isPackaged && (await agentSeedUpToDate(agentDir, version)))
		return;
	const source = agentBootstrapSource();
	try {
		const report = await seedAgentDirectory(source, agentDir);
		if (report.seedDirMissing) {
			log.warn("agent bootstrap source missing", source);
			return;
		}
		if (report.created.length > 0) await markAgentSeed(agentDir, version);
		log.info("agent bootstrap", {
			created: report.created,
			skipped: report.skipped,
		});
	} catch (error) {
		log.error("agent bootstrap failed", error);
	}
}
