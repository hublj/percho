import type { UpstreamModelInfo } from "@percho/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import type { ModelRow } from "./model-rows";

/** 能力数值压缩显示：1000000 → 1M，128000 → 128k */
export function compactTokens(n: number): string {
	return n >= 1_000_000
		? `${Math.round(n / 1_000_000)}M`
		: n >= 1000
			? `${Math.round(n / 1000)}k`
			: String(n);
}

/* UpstreamModelList：拉取结果的搜索 / 勾选 / 导入面板 */
export function UpstreamModelList({
	upstream,
	rows,
	onImport,
}: {
	upstream: readonly UpstreamModelInfo[];
	rows: readonly ModelRow[];
	onImport: (models: UpstreamModelInfo[]) => void;
}) {
	const t = useT();
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
	const existing = new Set(rows.map((row) => row.id.trim()).filter(Boolean));
	const needle = query.trim().toLowerCase();
	const available = upstream.filter(
		(model) =>
			!needle || model.id.toLowerCase().includes(needle) || (model.name ?? "").toLowerCase().includes(needle),
	);
	const pending = available.filter((model) => !existing.has(model.id));
	const picked = available.filter((model) => selected.has(model.id) && !existing.has(model.id));

	const toggle = (id: string) =>
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	return (
		<div className="mt-1.5 rounded-lg border border-border bg-hover/40 p-2">
			<div className="flex items-center justify-between gap-1.5">
				<span className="text-ui-11 font-medium text-ink-dim">
					{t("settings.providers.upstreamListTitle", { count: upstream.length })}
				</span>
				<div className="flex items-center gap-1">
					<button
						type="button"
						className="rounded px-1 py-0.5 text-ui-10 text-ink-faint transition-colors hover:bg-hover hover:text-ink"
						onClick={() => setSelected(new Set())}
					>
						{t("settings.providers.upstreamClearSelection")}
					</button>
					<button
						type="button"
						className="rounded px-1 py-0.5 text-ui-10 text-ink-faint transition-colors hover:bg-hover hover:text-ink"
						onClick={() => setSelected(new Set(pending.map((model) => model.id)))}
					>
						{t("settings.providers.upstreamSelectAll")}
					</button>
				</div>
			</div>
			<input
				className="mt-1.5 w-full rounded-lg border border-border bg-surface px-2 py-1 text-ui-11 outline-none focus:border-ink-faint"
				placeholder={t("settings.providers.upstreamSearch")}
				value={query}
				onChange={(e) => setQuery(e.target.value)}
			/>
			<ul className="mt-1 max-h-44 space-y-0.5 overflow-y-auto">
				{available.map((model) => {
					const imported = existing.has(model.id);
					return (
						<li key={model.id}>
							<label
								className={`flex items-center gap-2 rounded px-1 py-1 text-ui-11 ${
									imported ? "cursor-default text-ink-faint" : "cursor-pointer text-ink-dim hover:bg-surface"
								}`}
							>
								<input
									type="checkbox"
									className="h-3 w-3 shrink-0"
									checked={imported || selected.has(model.id)}
									disabled={imported}
									onChange={() => toggle(model.id)}
								/>
								<span className="min-w-0 flex-1 truncate" title={model.id}>
									{model.id}
								</span>
								<span className="shrink-0 text-ui-10 text-ink-faint">
									{[model.contextWindow, model.maxTokens]
										.filter((n): n is number => n !== undefined)
										.map(compactTokens)
										.join(" / ")}
								</span>
								{imported && (
									<span className="shrink-0 text-ui-10">{t("settings.providers.upstreamImported")}</span>
								)}
							</label>
						</li>
					);
				})}
				{available.length === 0 && (
					<li className="px-1 py-2 text-ui-10 text-ink-faint">{t("settings.providers.upstreamNoMatch")}</li>
				)}
			</ul>
			<div className="mt-1.5 flex items-center gap-1.5">
				<button
					type="button"
					className="rounded-lg bg-ink px-2 py-1 text-ui-11 text-on-ink transition-colors hover:bg-ink-2 disabled:opacity-40"
					disabled={picked.length === 0}
					onClick={() => {
						onImport(picked);
						setSelected(new Set());
					}}
				>
					{t("settings.providers.upstreamImportSelected", { count: picked.length })}
				</button>
				<span className="text-ui-10 text-ink-faint">
					{t("settings.providers.upstreamFetched", { count: upstream.length })}
				</span>
			</div>
		</div>
	);
}
