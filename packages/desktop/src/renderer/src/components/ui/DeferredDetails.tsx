import {
	createContext,
	forwardRef,
	type MouseEventHandler,
	type ReactNode,
	type Ref,
	useContext,
	useId,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { clearSelectionWithin } from "../../lib/clear-selection-within";
import { useExitPresence } from "../../lib/use-exit-presence";
import { useSessionViewStore } from "../../stores/session-view";

export const SessionViewContext = createContext<string | null>(null);

export function useDetailValue(key: string, fallback = false): [boolean, (open: boolean) => void] {
	const sessionId = useContext(SessionViewContext);
	const saved = useSessionViewStore((s) => {
		const details = sessionId ? s.bySession[sessionId]?.details : undefined;
		return details?.[key];
	});
	const [local, setLocal] = useState(fallback);
	useLayoutEffect(() => {
		if (sessionId && fallback && saved === undefined && useSessionViewStore.getState().bySession[sessionId]) {
			useSessionViewStore.getState().setDetail(sessionId, key, true);
		}
	}, [sessionId, key, fallback, saved]);
	return [
		saved ?? local,
		(open) => {
			if (sessionId) useSessionViewStore.getState().setDetail(sessionId, key, open);
			else setLocal(open);
		},
	];
}

export interface DeferredDetailsProps {
	viewKey?: string;
	className?: string;
	summaryClassName?: string;
	bodyClassName?: string;
	defaultOpen?: boolean;
	summary: ReactNode;
	summaryRef?: Ref<HTMLElement>;
	summaryOnContextMenu?: MouseEventHandler<HTMLElement>;
	/** 外部驱动的临时展开（流式进行中的思考行/工具卡）：不写入会话视图状态，
	 * 信号消失即自动收起；用户手动点过之后转为手动状态，不再受自动信号控制。 */
	autoOpen?: boolean;
	children: ReactNode | (() => ReactNode);
	sectionKey?: string;
}

/** Native details semantics/animation, with no expensive child tree while closed. */
export const DeferredDetails = forwardRef<HTMLDetailsElement, DeferredDetailsProps>(function DeferredDetails(
	{
		viewKey,
		className,
		summaryClassName,
		bodyClassName,
		defaultOpen = false,
		summary,
		summaryRef,
		summaryOnContextMenu,
		autoOpen,
		children,
		sectionKey,
	},
	forwarded,
) {
	const localKey = useId();
	const [storedOpen, setStoredOpen] = useDetailValue(viewKey ?? localKey, defaultOpen);
	/**
	 * 自动展开只影响渲染，不落会话视图状态 —— 一旦写进 store，历史组会被永久打开，
	 * 组结束/下一步开始时收不回去。用户手动点击后 touched 置位，此后完全按手动状态走。
	 */
	const touched = useRef(false);
	const open = autoOpen !== undefined && !touched.current ? autoOpen : storedOpen;
	const setOpen = (next: boolean) => {
		touched.current = true;
		setStoredOpen(next);
	};
	const ref = useRef<HTMLDetailsElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);
	// toggle 事件在 DOM 更新后才派发：用提交后的 ref 判定，避免把自动展开/收起的
	// 原生 toggle 误当成用户点击（那样会把自动状态写进 store 并顶掉后续自动信号）
	const openRef = useRef(open);
	useLayoutEffect(() => {
		openRef.current = open;
	}, [open]);
	useImperativeHandle(forwarded, () => ref.current as HTMLDetailsElement);
	const present = useExitPresence(open, ref, "height", "::details-content");
	useLayoutEffect(() => {
		if (open || !bodyRef.current) return;
		const body = bodyRef.current;
		clearSelectionWithin(body);
		if (body.contains(document.activeElement))
			ref.current?.querySelector("summary")?.focus({ preventScroll: true });
	}, [open]);
	return (
		<details
			ref={ref}
			className={className}
			open={open}
			data-section-key={sectionKey}
			data-view-key={viewKey}
			onToggle={(event) => {
				if (event.currentTarget.open !== openRef.current) setOpen(event.currentTarget.open);
			}}
		>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: 原生 summary 自带键盘激活；点击接入受控展开状态 */}
			<summary
				ref={summaryRef}
				className={summaryClassName}
				onContextMenu={summaryOnContextMenu}
				onClick={(event) => {
					if (
						event.button !== 0 ||
						(event.target instanceof Element && event.target.closest("button,a,input,select,textarea"))
					)
						return;
					event.preventDefault();
					setOpen(!open);
				}}
			>
				{summary}
			</summary>
			{present && (
				<div ref={bodyRef} className={bodyClassName} data-detail-body="" inert={!open}>
					{typeof children === "function" ? children() : children}
				</div>
			)}
		</details>
	);
});
