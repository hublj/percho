import type { ProviderInfo, UpstreamModelInfo } from "@percho/shared";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../../../i18n";
import { useSettingsStore } from "../../../stores/settings";
import { HintIcon } from "../HintIcon";
import { ModelRowsEditor } from "./ModelRowsEditor";
import { type ModelRow, modelsToRows, rowsToModelInputs, rowsValid } from "./model-rows";
import { createUpstreamModelsLoader, EMPTY_UPSTREAM_MODELS_STATE } from "./upstream-models-loader";

const inputClass =
	"w-full rounded-lg border border-border px-2.5 py-1.5 text-ui-12 outline-none focus:border-ink-faint disabled:cursor-not-allowed disabled:text-ink-faint";

const EMPTY_UPSTREAM_MODELS: UpstreamModelInfo[] = [];

/**
 * 内置 provider 的端点覆写 + 模型列表编辑。
 *
 * - baseUrl 留空保存 = 清除覆写回官方端点；
 * - 模型默认沿用官方列表（表单空着 = 共享官方），点「自动获取」从填写的地址拉上游 `/models`，
 *   在清单里勾选导入后即覆盖官方列表；清空模型行再保存 = 回到官方列表。
 */
export function BuiltinProviderEditForm({
	provider,
	onDone,
}: {
	provider: ProviderInfo;
	onDone: () => void;
}) {
	const t = useT();
	const setProviderBaseUrl = useSettingsStore((s) => s.setProviderBaseUrl);
	const setProviderModels = useSettingsStore((s) => s.setProviderModels);
	const listUpstreamModels = useSettingsStore((s) => s.listUpstreamModels);
	const [baseUrl, setBaseUrl] = useState(provider.baseUrl ?? "");
	const [key, setKey] = useState("");
	const [rows, setRows] = useState<ModelRow[]>(() => modelsToRows(provider.customModels ?? []));
	const [upstream, setUpstream] = useState(EMPTY_UPSTREAM_MODELS_STATE);
	/** 后端探测补全过的基址（站点根 → .../v1）：非空时取代静态提示 */
	const [normalizedBaseUrl, setNormalizedBaseUrl] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const upstreamLoader = useMemo(
		() => createUpstreamModelsLoader(listUpstreamModels, setUpstream),
		[listUpstreamModels],
	);
	useEffect(() => () => upstreamLoader.dispose(), [upstreamLoader]);

	/** 拉取要打到真实端点：填了地址或已存过覆写地址才可用，官方默认端点不在这里猜 */
	const canFetch = baseUrl.trim().length > 0 || (provider.baseUrl ?? "").trim().length > 0;

	const fetchUpstream = async () => {
		// 表单里现填的凭证：留空时后端会去解析该 provider 已存的凭证
		const typedAuth = key.trim();
		const result = await upstreamLoader.load({
			providerId: provider.id,
			baseUrl,
			// 留空：后端按内置 provider 的官方协议选择认证方式
			api: "",
			apiKey: typedAuth,
		});
		if (!result) return;
		if (result.baseUrl === baseUrl.trim().replace(/\/+$/, "")) return;
		setBaseUrl(result.baseUrl);
		setNormalizedBaseUrl(result.baseUrl);
	};

	const save = async () => {
		setSubmitting(true);
		try {
			await setProviderBaseUrl(provider.id, baseUrl, key || undefined);
			// 空列表 = 回到官方模型列表（后端删掉 models 键），不会误覆盖
			await setProviderModels(provider.id, rowsToModelInputs(rows));
			onDone();
		} catch {
			// 错误已写入 store.error，表单保持打开
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div className="mt-2 border-t border-border pt-2.5">
			<div className="flex items-center gap-1.5">
				<h3 className="text-ui-13 font-medium text-ink">
					{t("settings.providers.builtinEditTitle", { name: provider.name })}
				</h3>
				<HintIcon label={t("settings.providers.builtinHint", { name: provider.name })} />
			</div>
			<div className="mt-2">
				<input
					className={inputClass}
					placeholder={t("settings.providers.builtinBaseUrl")}
					value={baseUrl}
					onChange={(e) => {
						setBaseUrl(e.target.value);
						setNormalizedBaseUrl(null);
						upstreamLoader.invalidate();
					}}
				/>
			</div>
			<div className="mt-2">
				<input
					type="password"
					className={inputClass}
					placeholder={t("settings.providers.customKeyKeep")}
					value={key}
					onChange={(e) => {
						setKey(e.target.value);
						upstreamLoader.invalidate();
					}}
				/>
			</div>
			{normalizedBaseUrl && (
				<p className="mt-1 text-ui-10 leading-relaxed text-ink-faint">
					{t("settings.providers.upstreamBaseUrlFixed", { baseUrl: normalizedBaseUrl })}
				</p>
			)}
			<div className="mt-2 border-t border-border pt-2.5">
				<h4 className="text-ui-11 font-medium text-ink-dim">{t("settings.providers.modelsSection")}</h4>
				<ModelRowsEditor
					rows={rows}
					onChange={setRows}
					upstream={upstream.models ?? EMPTY_UPSTREAM_MODELS}
					fetching={upstream.loading}
					fetchError={
						upstream.error ?? (upstream.models?.length === 0 ? t("settings.providers.upstreamEmpty") : null)
					}
					onFetch={canFetch ? () => void fetchUpstream() : undefined}
				/>
				{!canFetch && (
					<p className="mt-1 text-ui-10 leading-relaxed text-ink-faint">
						{t("settings.providers.builtinModelsNeedBaseUrl")}
					</p>
				)}
			</div>
			<div className="mt-2 flex justify-end gap-2">
				<button
					type="button"
					className="rounded-lg px-3 py-1.5 text-ui-12 text-ink-dim transition-colors hover:bg-hover"
					onClick={onDone}
				>
					{t("common.cancel")}
				</button>
				<button
					type="button"
					className="rounded-lg bg-ink px-3 py-1.5 text-ui-12 font-medium text-on-ink transition-colors hover:bg-ink-2 disabled:opacity-40"
					onClick={() => void save()}
					disabled={submitting || !rowsValid(rows)}
				>
					{submitting ? t("settings.providers.submitting") : t("common.save")}
				</button>
			</div>
		</div>
	);
}
