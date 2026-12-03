import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { describe, expect, it, vi } from "vitest";
import { SettingsService } from "../src/settings/settings";

/** 真临时 agent 目录 + 假 runtime：写盘走真实 fs，只把 refresh 换成 spy */
async function withTmpSettings(
	body: (svc: SettingsService, dir: string, refresh: ReturnType<typeof vi.fn>) => Promise<void>,
	seed?: Record<string, unknown>,
): Promise<void> {
	const dir = mkdtempSync(join(tmpdir(), "percho-provider-models-"));
	const prev = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = dir;
	const refresh = vi.fn().mockResolvedValue({ aborted: false, errors: new Map() });
	const svc = new SettingsService(async () => ({ refresh }) as unknown as ModelRuntime);
	try {
		if (seed) writeFileSync(join(dir, "models.json"), JSON.stringify({ providers: seed }));
		await body(svc, dir, refresh);
	} finally {
		process.env.PI_CODING_AGENT_DIR = prev;
	}
}

function readProviders(dir: string): Record<string, Record<string, unknown>> {
	const raw = readFileSync(join(dir, "models.json"), "utf-8");
	return (JSON.parse(raw).providers ?? {}) as Record<string, Record<string, unknown>>;
}

describe("SettingsService.setProviderModels", () => {
	it("内置 provider：写入 models 覆盖官方列表，保留已有 baseUrl，并刷新运行时模型", async () => {
		await withTmpSettings(async (svc, dir, refresh) => {
			await svc.setProviderModels("deepseek", [
				{ id: "deepseek-v3", contextWindow: 128000, maxTokens: 8192 },
				{ id: "deepseek-r1", reasoning: true, imageInput: true },
			]);

			expect(readProviders(dir).deepseek).toEqual({
				models: [
					{ id: "deepseek-v3", contextWindow: 128000, maxTokens: 8192 },
					{ id: "deepseek-r1", reasoning: true, input: ["text", "image"] },
				],
			});
			// 写完必须刷新运行时模型，聊天框的模型选择器才看得到
			expect(refresh).toHaveBeenCalledWith({ allowNetwork: false });
		});
	});

	it("内置 provider：保留条目里原有字段（只换 models）", async () => {
		await withTmpSettings(
			async (svc, dir) => {
				await svc.setProviderModels("deepseek", [{ id: "deepseek-v3" }]);
				expect(readProviders(dir).deepseek).toMatchObject({
					baseUrl: "https://relay.example/v1",
					api: "openai-completions",
					models: [{ id: "deepseek-v3" }],
				});
			},
			{
				deepseek: {
					baseUrl: "https://relay.example/v1",
					api: "openai-completions",
					headers: { "x-custom": "1" },
				},
			},
		);
	});

	it("内置 provider：空数组 = 删掉 models 回到官方列表；没有其他字段时整条清掉", async () => {
		await withTmpSettings(async (svc, dir) => {
			await svc.setProviderModels("deepseek", [{ id: "deepseek-v3" }]);
			expect(readProviders(dir).deepseek).toEqual({ models: [{ id: "deepseek-v3" }] });

			await svc.setProviderModels("deepseek", []);
			expect(readProviders(dir).deepseek).toBeUndefined();
		});
	});

	it("空 id 与重复 id 被丢弃，非法 token 数被拒绝", async () => {
		await withTmpSettings(async (svc, dir) => {
			await svc.setProviderModels("deepseek", [{ id: "  " }, { id: "a" }, { id: "a", contextWindow: 4096 }]);
			// 重复 id 先到先得，后面的丢弃（表单从上到下填，第一条是用户本意）
			expect(readProviders(dir).deepseek?.models).toEqual([{ id: "a" }]);

			await expect(svc.setProviderModels("deepseek", [{ id: "b", contextWindow: -1 }])).rejects.toThrow(
				"必须是正数",
			);
		});
	});

	it("自定义 provider：更新已存在的 models，不动 baseUrl 与 api", async () => {
		await withTmpSettings(
			async (svc, dir) => {
				await svc.setProviderModels("proxy", [{ id: "gpt-5-mini", contextWindow: 64000 }]);
				expect(readProviders(dir).proxy).toMatchObject({
					baseUrl: "https://proxy.example/v1",
					api: "openai-completions",
					models: [{ id: "gpt-5-mini", contextWindow: 64000 }],
				});
			},
			{
				proxy: {
					baseUrl: "https://proxy.example/v1",
					api: "openai-completions",
					models: [{ id: "gpt-5" }],
				},
			},
		);
	});

	it("自定义 provider：不存在或清空模型都拒绝", async () => {
		await withTmpSettings(
			async (svc) => {
				await expect(svc.setProviderModels("missing", [{ id: "x" }])).rejects.toThrow("Provider 不存在");
				await expect(svc.setProviderModels("proxy", [])).rejects.toThrow("模型列表不能为空");
			},
			{ proxy: { baseUrl: "https://proxy.example/v1", api: "openai-completions" } },
		);
	});
});
