/*
 * 插件实例的公共面（字段 + 各 mixin 方法）集中声明。
 *
 * 为什么要有这个文件：
 *   1. 各模块的方法经 Object.assign 挂到 NavDockPlugin.prototype，方法体里的
 *      this 就是插件实例。此前用 `this: any` 偷懒，社区审核的
 *      typescript-eslint no-unsafe-* 会在每个访问点刷警告（几百条）。这里把
 *      公共面写实，各模块用 `this: NavDockHost`，所有访问都有类型。
 *   2. 不 import main.ts 的类（避免循环依赖）：方法签名即契约，main.ts 里用
 *      declare 字段声明同一批方法，两边由 tsc 交叉校验。
 *
 * ⚠ 新增 mixin 方法时：在这里加签名 + 在 main.ts 里加对应的 declare 字段。
 */
import type { Command, Component, Plugin, Scope, TFile, WorkspaceLeaf } from 'obsidian';
import type { NavDockSettings } from './constants';
import type { Lang, Strings } from './i18n';
import type { HoverParentLike, HoverPopoverLike, MarkdownEmbedLike } from './shims';

export interface OpenPanelOptions {
	pinned?: boolean;
	placement?: 'dock' | 'center';
}

export interface LinkTarget {
	file: TFile | null;
	subpath: string;
}

export interface NavDockHost extends Plugin {
	// ---- 实例字段（main.ts 里声明）----
	settings: NavDockSettings;

	uiLang: Lang;
	cmdToggle: Command | null;
	cmdOpenInTab: Command | null;

	panelEl: HTMLElement | null;
	renderComponent: Component | null;
	closeTimer: number | null;
	resizing: boolean;
	lastWarnAt: number;
	pinned: boolean;
	currentFilePath: string;
	placement: 'dock' | 'center';
	backdropEl: HTMLElement | null;
	ribbonEl: HTMLElement | null;

	lastUserLeaf: WorkspaceLeaf | null;
	selfActivated: Set<WorkspaceLeaf>;

	hoverParent: HoverParentLike | null;
	hoverSourceRegistered: boolean;
	lastPointer: { x: number | null; y: number | null };
	popoverSeenAt: number;

	embed: MarkdownEmbedLike | null;
	editScope: Scope | null;

	// ---- 文档内搜索（search.ts 用）----
	searchEl: HTMLElement | null;
	searchInput: HTMLInputElement | null;
	searchQuery: string;
	searchMatches: Range[];
	searchIndex: number;
	searchFocused: boolean;

	// ---- lifecycle.ts ----
	registerHoverSource(): void;
	unregisterHoverSource(): void;
	loadSettings(): Promise<void>;
	uiStrings(): Strings;
	setLanguage(value: string): Promise<void>;
	applyLanguage(): void;
	saveSettings(): Promise<void>;
	refreshRibbonIcon(): void;
	decorateTriggerButton(btn: HTMLElement): void;
	setTrigger(trigger: 'hover' | 'click'): Promise<void>;
	openByHover(): void;
	togglePinned(): void;
	openInTab(): void;

	// ---- panel.ts ----
	resolveFile(): TFile | null;
	warnOnce(message: string): void;
	openPanel(options?: OpenPanelOptions): Promise<void>;
	scrollPanelToHeading(heading: string): void;
	applySize(): void;
	bindResize(panel: HTMLElement, handle: HTMLElement): void;
	reposition(): void;
	closePanel(reason?: string): void;

	// ---- embed.ts ----
	renderPanelContent(sizer: HTMLElement, file: TFile): Promise<void>;
	mountEmbed(containerEl: HTMLElement, file: TFile): boolean;
	teardownEmbed(): void;
	isEditing(): boolean;
	handleBodyClick(evt: MouseEvent): void;
	enterEditing(): void;
	exitEditing(): void;
	pushEditScope(): void;
	popEditScope(): void;

	// ---- search.ts ----
	mountSearchBar(panel: HTMLElement, body: HTMLElement): void;
	syncSearchBar(): void;
	unmountSearchBar(): void;
	clearSearchHighlights(): void;
	runSearch(rawQuery: string): void;
	applySearchHighlights(): void;
	updateSearchCount(): void;
	stepSearch(delta: number): void;
	scrollToCurrentMatch(): void;
	clearSearchQuery(): void;

	// ---- preview.ts ----
	handlePanelLinkHover(evt: MouseEvent): void;
	armPopoverGuard(hoverParent: HoverParentLike): void;
	bindPopoverGuard(pop: HoverPopoverLike): void;
	isInsideHoverPopover(el: Element): boolean;
	dismissHoverPreview(): void;
	unpinHoverPreview(): void;
	swallowEscape(evt: Event): void;
	isStillInUse(): boolean;
	isPointerInside(): boolean;
	scheduleClose(): void;
	cancelClose(): void;

	// ---- pane.ts ----
	isLiveLeaf(leaf: WorkspaceLeaf | null): boolean;
	leafFromEl(el: EventTarget | null): WorkspaceLeaf | null;
	getActiveMainLeaf(): WorkspaceLeaf | null;
	createTabBeside(leaf: WorkspaceLeaf | null): WorkspaceLeaf;
	findOpenLeaf(file: TFile | null): WorkspaceLeaf | null;
	activateLeaf(leaf: WorkspaceLeaf, file: TFile | null, subpath?: string): void;
	markSelfActivated(leaf: WorkspaceLeaf | null): void;
	openFileBeside(file: TFile, subpath?: string): WorkspaceLeaf;
	resolveLinkTarget(href: string): LinkTarget;
}
