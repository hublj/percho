// @vitest-environment happy-dom
import type { ActivityEntry, MetaItem, UIToolCall } from "@percho/shared";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSessionViewStore } from "../../stores/session-view";
import { SessionViewContext } from "../ui/DeferredDetails";
import { MetaGroup } from "./MetaGroup";

vi.mock("thinking-orbs", () => ({ ThinkingOrb: () => <span data-orb="" /> }));
vi.mock("../../i18n", async () => {
	const { zh } = await import("../../i18n/zh");
	return {
		useI18nStore: (select: (state: { language: string }) => unknown) => select({ language: "zh" }),
		useT: () => (key: string) =>
			key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], zh) ?? key,
	};
});

let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement | undefined;
const SESSION = "auto-expand";

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.spyOn(window, "matchMedia").mockReturnValue({
		matches: true,
		addEventListener() {},
		removeEventListener() {},
	} as unknown as MediaQueryList);
	useSessionViewStore.setState({ bySession: {} });
	useSessionViewStore.getState().ensure(SESSION);
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});

afterEach(async () => {
	await act(() => root?.unmount());
	container?.remove();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function tool(key: string, name: string, state: UIToolCall["state"]): UIToolCall {
	return {
		key,
		id: key,
		name,
		args: `{"q":"${name}"}`,
		output: state === "done" ? `${name} output` : "",
		state,
	};
}

function detail(viewKey: string): HTMLDetailsElement | null {
	return container?.querySelector<HTMLDetailsElement>(`details[data-view-key="${viewKey}"]`) ?? null;
}

async function render(node: ReactNode) {
	await act(() =>
		root?.render(<SessionViewContext.Provider value={SESSION}>{node}</SessionViewContext.Provider>),
	);
}

async function clickSummary(viewKey: string) {
	await act(() =>
		detail(viewKey)
			?.querySelector("summary")
			?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
	);
}

it("运行中自动展开整组与当前工具卡，且不写入会话视图状态", async () => {
	const running: MetaItem = {
		sourceId: "m1",
		thinking: "先看看目录",
		tools: [tool("a", "read", "running")],
		activity: [
			{ id: "t1", kind: "thinking", text: "先看看目录" },
			{ id: "c0", kind: "tool", name: "read", args: '{"q":"read"}' },
		],
	};
	await render(<MetaGroup items={[running]} working viewKey="g" />);

	expect(detail("meta:g")?.open).toBe(true);
	expect(detail("thinking:m1")?.open).toBe(false);
	expect(detail("tool:a")?.open).toBe(true);
	// 自动展开是渲染态，不是用户选择：store 里不能留下任何 detail 键
	expect(useSessionViewStore.getState().bySession[SESSION]?.details).toEqual({});
});

it("下一步开始时自动收起上一步，只展开新的当前步骤", async () => {
	const first: MetaItem = {
		sourceId: "m1",
		thinking: "",
		tools: [tool("a", "read", "running")],
		activity: [{ id: "c0", kind: "tool", name: "read", args: "" }],
	};
	await render(<MetaGroup items={[first]} working endImmediately viewKey="g" />);
	expect(detail("tool:a")?.open).toBe(true);

	const second: MetaItem = {
		sourceId: "m2",
		thinking: "",
		tools: [tool("b", "edit", "running")],
		activity: [{ id: "c0", kind: "tool", name: "edit", args: "" }],
	};
	await render(<MetaGroup items={[first, second]} working endImmediately viewKey="g" />);
	expect(detail("tool:a")?.open).toBe(false);
	expect(detail("tool:b")?.open).toBe(true);
});

it("思考流式时展开思考行，思考结束转入工具后收起", async () => {
	const thinkingActivity: ActivityEntry[] = [{ id: "t1", kind: "thinking", text: "推理中" }];
	const thinking: MetaItem = {
		sourceId: "m1",
		thinking: "推理中",
		tools: [],
		activity: thinkingActivity,
	};
	await render(<MetaGroup items={[thinking]} working endImmediately viewKey="g" />);
	expect(detail("thinking:m1")?.open).toBe(true);

	const tooling: MetaItem = {
		sourceId: "m1",
		thinking: "推理中",
		tools: [tool("a", "read", "running")],
		activity: [...thinkingActivity, { id: "c0", kind: "tool", name: "read", args: "" }],
	};
	await render(<MetaGroup items={[tooling]} working endImmediately viewKey="g" />);
	expect(detail("thinking:m1")?.open).toBe(false);
	expect(detail("tool:a")?.open).toBe(true);
});

it("整组跑完后自动折叠回摘要行", async () => {
	const running: MetaItem = {
		sourceId: "m1",
		thinking: "",
		tools: [tool("a", "read", "running")],
		activity: [{ id: "c0", kind: "tool", name: "read", args: "" }],
	};
	await render(<MetaGroup items={[running]} working endImmediately viewKey="g" />);
	expect(detail("meta:g")?.open).toBe(true);

	const done: MetaItem = { sourceId: "m1", thinking: "", tools: [tool("a", "read", "done")] };
	await render(
		<MetaGroup
			items={[done, { sourceId: "m2", thinking: "", tools: [tool("b", "edit", "done")] }]}
			working={false}
			endImmediately
			viewKey="g"
		/>,
	);
	expect(detail("meta:g")?.open).toBe(false);
	// 展开历史组复查：内层步骤不再有任何自动展开
	await clickSummary("meta:g");
	expect(detail("tool:a")?.open).toBe(false);
	expect(detail("tool:b")?.open).toBe(false);
});

it("用户手动折叠后，后续流式更新不会把它重新顶开", async () => {
	const running: MetaItem = {
		sourceId: "m1",
		thinking: "",
		tools: [tool("a", "read", "running")],
		activity: [{ id: "c0", kind: "tool", name: "read", args: "" }],
	};
	await render(<MetaGroup items={[running]} working endImmediately viewKey="g" />);
	await clickSummary("meta:g");
	expect(detail("meta:g")?.open).toBe(false);

	const next: MetaItem = { ...running, thinking: "继续" };
	await render(<MetaGroup items={[next]} working endImmediately viewKey="g" />);
	expect(detail("meta:g")?.open).toBe(false);
});

it("autoExpand 关闭时保持全折叠语义", async () => {
	const running: MetaItem = {
		sourceId: "m1",
		thinking: "",
		tools: [tool("a", "read", "running")],
		activity: [{ id: "c0", kind: "tool", name: "read", args: "" }],
	};
	await render(<MetaGroup items={[running]} working endImmediately autoExpand={false} viewKey="g" />);
	expect(detail("meta:g")?.open).toBe(false);
	// 手动展开组后，当前步骤也不会自动展开
	await clickSummary("meta:g");
	expect(detail("tool:a")?.open).toBe(false);
});
