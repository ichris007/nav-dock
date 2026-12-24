/*
 * Obsidian 内部 API 适配层。
 *
 * 这些接口**不在 obsidian.d.ts 里**，全部集中在这一点声明与访问。好处是：
 *   1. 升级 Obsidian 时只需在这里核对，不用全库 grep；
 *   2. 「类型管不到的地方」一眼可见 —— 本插件的核心能力几乎全建立在这些内部 API 上，
 *      所以千万不要因为「有类型」就以为安全，真正的保障是 asar 逆向 + headless 实测。
 *
 * 每一项都注明它在 1.14.4 asar 里的实证位置。
 */
import type { App, Component, OpenViewState, TFile, Workspace, WorkspaceLeaf } from 'obsidian';

/** 嵌入的编辑态（editMode）上被我们碰到的成员 */
export interface EditModeLike {
	focus?: () => void;
	register?: (cb: () => void) => void;
}

/** embedRegistry 创建的 MarkdownEmbed（editable 的那一个），继承 Component */
export type MarkdownEmbedLike = Component & {
	editable?: boolean;
	editMode?: EditModeLike | null;
	loadFile: () => Promise<void>;
	showEditor: () => void;
	showPreview: (force?: boolean) => void;
};

/** page-preview / HoverPopover 挂在 hoverParent 上的预览浮层 */
export interface HoverPopoverLike {
	hoverEl: HTMLElement;
	embed: MarkdownEmbedLike | null;
	targetEl?: HTMLElement;
	isFocused?: boolean;
	setIsFocused?: (v: boolean) => void;
	transition?: () => void;
	hide?: () => void;
}

/** 我们自己创建的悬停预览宿主；HoverPopover.onShow 会往上面写 hoverPopover */
export interface HoverParentLike {
	hoverPopover: HoverPopoverLike | null;
}

/** 预览浮层的根元素：我们会在上面挂 __navDockGuard 标记（已挂过点击接管） */
export type HoverEl = HTMLElement & { __navDockGuard?: boolean };

/** Workspace 上不在 d.ts 的成员（1.14.4 asar 实证：Workspace.prototype.*） */
export interface WorkspaceInternals {
	/** 注册悬停预览来源，defaultMod=false 表示不用按 Cmd */
	registerHoverLinkSource?: (source: string, info: { display: string; defaultMod: boolean }) => void;
	unregisterHoverLinkSource?: (source: string) => void;
	/** 在指定标签组内、activeTime 最大的 tab 右侧新建叶子（1.14.4 原型方法） */
	createLeafInTabGroup?: (group: unknown) => WorkspaceLeaf;
	/** 叶子是否还挂在工作区里 */
	isAttached?: (leaf: WorkspaceLeaf) => boolean;
}

export type WorkspaceWithInternals = Workspace & WorkspaceInternals;

/** WorkspaceLeaf 上不在 d.ts 的成员（1.14.4 asar 实证） */
export type LeafLike = WorkspaceLeaf & {
	/** 叶子容器的根元素（DOM 归属判定用） */
	containerEl?: HTMLElement;
	/** 最近激活时间戳（标签组内排序用） */
	activeTime?: number;
	/** 在叶子内打开链接（panel.ts 点内部链接新开 tab 时用） */
	openLinkText: (linktext: string, sourcePath: string, openViewState?: OpenViewState) => Promise<void>;
};

/** embedRegistry.getEmbedCreator 的 ctx 参数（1.14.4 实证字段） */
export interface EmbedContext {
	app: App;
	containerEl: HTMLElement;
	linktext: string;
	sourcePath: string;
	depth: number;
	state: Record<string, unknown> | null;
}

/** App 上不在 d.ts 的成员 */
export interface AppInternals {
	embedRegistry?: {
		getEmbedCreator?: (
			file: TFile
		) => null | ((ctx: EmbedContext, file: TFile, subpath: string) => MarkdownEmbedLike);
	};
}

export type AppWithInternals = App & AppInternals;

/** 取 Workspace 的内部成员。 */
export function wsInternal(app: App): WorkspaceWithInternals {
	return app.workspace as WorkspaceWithInternals;
}

/** 取 App 的内部成员。 */
export function appInternal(app: App): AppWithInternals {
	return app as AppWithInternals;
}

/** 取 WorkspaceLeaf 的内部成员。 */
export function leafInternal(leaf: WorkspaceLeaf): LeafLike {
	return leaf as LeafLike;
}
