/*
 * 浮层顶部的「文档内搜索」栏。
 *
 * 搜索对象是浮层里已经渲染出来的正文 DOM（不是源 Markdown）：所见即所得，
 * 表格、链接文字、任务文本、callout 都能搜到，也不需要行号映射。
 *
 * 高亮走 CSS Custom Highlight API（CSS.highlights + ::highlight()），
 * 完全不改动 DOM —— 因此不会破坏 Obsidian 的链接委托、可编辑嵌入或局部重渲染。
 * 这是选它而不是往文本节点里塞 <mark> 的根本原因。
 *
 * 必须处理的三个点：
 *   1. 编辑态：CM6 接管正文 DOM，进编辑时清掉高亮、暂停搜索，退出后再按保存的
 *      查询词重跑；
 *   2. 聚焦钉住：搜索框获得焦点时临时钉住浮层，避免 hover 模式下打字到一半
 *      鼠标离开就收起；失焦后恢复收起计时；
 *   3. 关窗清理：CSS.highlights 是全局注册表，关窗必须 delete，不能残留高亮。
 */
import { setIcon } from 'obsidian';
import type { NavDockHost } from './types';

/** 全局高亮注册名，与 styles.css 里的 ::highlight(...) 一一对应 */
export const SEARCH_HL_ALL = 'nav-dock-search-all';
export const SEARCH_HL_CURRENT = 'nav-dock-search-current';
/** 命中数上限，避免超长文档输入单字时一次建出上万个 Range */
export const SEARCH_MAX_MATCHES = 300;

/** CSS Custom Highlight API 不在 d.ts / 老 lib.dom 里，这里只声明用到的部分 */
type HighlightCtor = new (...ranges: Range[]) => unknown;
interface HighlightRegistryLike {
	set(name: string, value: unknown): void;
	delete(name: string): void;
}
type WindowWithHighlight = Window & {
	CSS?: { highlights?: HighlightRegistryLike };
	Highlight?: HighlightCtor;
};

function highlightApi(): { registry: HighlightRegistryLike; Highlight: HighlightCtor } | null {
	const w = window as WindowWithHighlight;
	const registry = w.CSS && w.CSS.highlights;
	const Highlight = w.Highlight;
	if (!registry || typeof Highlight !== 'function') return null;
	return { registry, Highlight };
}

/** 搜索忽略的标签：脚本/样式不会是可见正文 */
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT']);

export const searchMethods = {
/** 在标题栏（如有）与正文之间插入搜索栏；已存在则先移除重建 */
mountSearchBar(this: NavDockHost, panel: HTMLElement, body: HTMLElement) {
	this.unmountSearchBar();
	if (!this.settings.showSearch) return;

	const S = this.uiStrings();
	const row = document.createElement('div');
	row.className = 'nav-dock-search';

	const input = document.createElement('input');
	input.type = 'search';
	input.className = 'nav-dock-search-input';
	input.setAttribute('placeholder', S.searchPlaceholder);
	input.setAttribute('aria-label', S.searchPlaceholder);
	input.setAttribute('autocomplete', 'off');
	input.setAttribute('spellcheck', 'false');
	row.appendChild(input);

	const count = document.createElement('span');
	count.className = 'nav-dock-search-count';
	row.appendChild(count);

	const prev = document.createElement('button');
	prev.className = 'clickable-icon nav-dock-search-prev';
	prev.setAttribute('aria-label', S.searchPrev);
	prev.setAttribute('data-tooltip-position', 'bottom');
	setIcon(prev, 'chevron-up');
	row.appendChild(prev);

	const next = document.createElement('button');
	next.className = 'clickable-icon nav-dock-search-next';
	next.setAttribute('aria-label', S.searchNext);
	next.setAttribute('data-tooltip-position', 'bottom');
	setIcon(next, 'chevron-down');
	row.appendChild(next);

	const clear = document.createElement('button');
	clear.className = 'clickable-icon nav-dock-search-clear';
	clear.setAttribute('aria-label', S.searchClear);
	clear.setAttribute('data-tooltip-position', 'bottom');
	setIcon(clear, 'x');
	row.appendChild(clear);

	// 插在 body 之前：有标题栏时紧跟标题栏，无标题栏时就是浮层第一行
	panel.insertBefore(row, body);
	this.searchEl = row;
	this.searchInput = input;

	input.addEventListener('input', () => this.runSearch(input.value));
	input.addEventListener('keydown', (evt) => {
		if (evt.key !== 'Enter') return;
		evt.preventDefault();
		evt.stopPropagation();
		this.stepSearch(evt.shiftKey ? -1 : 1);
	});
	// 聚焦即临时钉住，失焦后恢复收起计时
	input.addEventListener('focus', () => {
		this.searchFocused = true;
		this.cancelClose();
	});
	input.addEventListener('blur', () => {
		this.searchFocused = false;
		this.scheduleClose();
	});

	prev.addEventListener('click', (evt) => {
		evt.stopPropagation();
		this.stepSearch(-1);
	});
	next.addEventListener('click', (evt) => {
		evt.stopPropagation();
		this.stepSearch(1);
	});
	clear.addEventListener('click', (evt) => {
		evt.stopPropagation();
		input.value = '';
		this.runSearch('');
		input.focus();
	});
},

/** 设置页开关切换时，对已打开的浮层即时增删搜索栏 */
syncSearchBar(this: NavDockHost) {
	const panel = this.panelEl;
	if (!panel) return;
	const body = panel.querySelector<HTMLElement>('.nav-dock-body');
	if (!body) return;

	const query = this.searchQuery;
	this.unmountSearchBar();
	if (this.settings.showSearch) {
		this.mountSearchBar(panel, body);
		if (query && this.searchInput) {
			this.searchInput.value = query;
			this.runSearch(query);
		}
	}
	this.reposition();
},

/** 移除搜索栏并清掉全局高亮 */
unmountSearchBar(this: NavDockHost) {
	this.clearSearchHighlights();
	if (this.searchEl) {
		this.searchEl.remove();
		this.searchEl = null;
	}
	this.searchInput = null;
	this.searchQuery = '';
	this.searchMatches = [];
	this.searchIndex = 0;
	this.searchFocused = false;
},

/** 从 CSS.highlights 注销本插件的两个高亮名（关窗/进编辑/清空都要调） */
clearSearchHighlights(this: NavDockHost) {
	const api = highlightApi();
	if (!api) return;
	api.registry.delete(SEARCH_HL_ALL);
	api.registry.delete(SEARCH_HL_CURRENT);
},

/** 执行搜索：遍历正文文本节点，记录所有命中的 Range，高亮并跳到第一个 */
runSearch(this: NavDockHost, rawQuery: string) {
	const query = rawQuery.trim();
	this.searchQuery = query;
	this.searchMatches = [];
	this.searchIndex = 0;
	this.clearSearchHighlights();

	if (!query || !this.searchEl || !this.panelEl) {
		this.updateSearchCount();
		return;
	}
	// 编辑态下正文是 CM6 的 DOM，不搜也不高亮（保留查询词，退出编辑后重跑）
	if (this.isEditing()) {
		this.updateSearchCount();
		return;
	}

	const body = this.panelEl.querySelector<HTMLElement>('.nav-dock-body');
	if (!body) {
		this.updateSearchCount();
		return;
	}

	const needle = query.toLocaleLowerCase();
	const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
		acceptNode(node) {
			const parent = node.parentElement;
			if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
			if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
			// 跳过隐藏元素（浮层里 CSS 隐藏了 .inline-title / .metadata-container 等），
			// 否则高亮会出现在看不见的地方、计数也多算
			if (parent.getClientRects().length === 0) return NodeFilter.FILTER_REJECT;
			const st = getComputedStyle(parent);
			if (st.display === 'none' || st.visibility === 'hidden') return NodeFilter.FILTER_REJECT;
			return NodeFilter.FILTER_ACCEPT;
		},
	});

	let node: Node | null;
	while ((node = walker.nextNode()) && this.searchMatches.length < SEARCH_MAX_MATCHES) {
		const text = node.nodeValue ?? '';
		const lower = text.toLocaleLowerCase();
		// 极少数字符 lowerCase 后长度会变（如 İ），此时索引会错位，跳过该文本节点
		if (lower.length !== text.length) continue;
		let from = 0;
		for (;;) {
			const hit = lower.indexOf(needle, from);
			if (hit < 0) break;
			const range = document.createRange();
			range.setStart(node, hit);
			range.setEnd(node, hit + query.length);
			this.searchMatches.push(range);
			from = hit + query.length;
			if (this.searchMatches.length >= SEARCH_MAX_MATCHES) break;
		}
	}

	this.applySearchHighlights();
	this.updateSearchCount();
	if (this.searchMatches.length > 0) this.scrollToCurrentMatch();
},

/** 把当前匹配集合写进 CSS.highlights（current 与 all 互斥，避免层叠顺序歧义） */
applySearchHighlights(this: NavDockHost) {
	const api = highlightApi();
	if (!api) return;
	this.clearSearchHighlights();
	const matches = this.searchMatches;
	if (matches.length === 0) return;

	const others = matches.filter((_, i) => i !== this.searchIndex);
	if (others.length > 0) api.registry.set(SEARCH_HL_ALL, new api.Highlight(...others));
	api.registry.set(SEARCH_HL_CURRENT, new api.Highlight(matches[this.searchIndex]));
},

/** 更新计数文案与按钮可用态 */
updateSearchCount(this: NavDockHost) {
	if (!this.searchEl) return;
	const S = this.uiStrings();
	const count = this.searchEl.querySelector<HTMLElement>('.nav-dock-search-count');
	const prev = this.searchEl.querySelector<HTMLButtonElement>('.nav-dock-search-prev');
	const next = this.searchEl.querySelector<HTMLButtonElement>('.nav-dock-search-next');
	const clear = this.searchEl.querySelector<HTMLButtonElement>('.nav-dock-search-clear');

	const hasQuery = this.searchQuery.length > 0;
	this.searchEl.classList.toggle('has-query', hasQuery);
	this.searchEl.classList.toggle('is-editing', this.isEditing());
	if (count) {
		if (!hasQuery) count.textContent = '';
		else if (this.isEditing()) count.textContent = S.searchEditHint;
		else if (this.searchMatches.length === 0) count.textContent = S.searchNoMatch;
		else count.textContent = S.searchCount(this.searchIndex + 1, this.searchMatches.length);
	}
	const canStep = hasQuery && !this.isEditing() && this.searchMatches.length > 0;
	if (prev) prev.disabled = !canStep;
	if (next) next.disabled = !canStep;
	if (clear) clear.disabled = !hasQuery;
},

/** 跳到上一个 / 下一个匹配，循环 */
stepSearch(this: NavDockHost, delta: number) {
	const total = this.searchMatches.length;
	if (total === 0 || this.isEditing()) return;
	this.searchIndex = (this.searchIndex + delta + total) % total;
	this.applySearchHighlights();
	this.updateSearchCount();
	this.scrollToCurrentMatch();
},

/** 把当前匹配滚进正文可视区（只滚浮层正文，不动主窗口） */
scrollToCurrentMatch(this: NavDockHost) {
	const range = this.searchMatches[this.searchIndex];
	const body = this.panelEl?.querySelector<HTMLElement>('.nav-dock-body');
	if (!range || !body) return;
	const r = range.getBoundingClientRect();
	const b = body.getBoundingClientRect();
	// 已经在可视区内就不动，避免每敲一个字都跳一下
	if (r.top >= b.top + 4 && r.bottom <= b.bottom - 4) return;
	const target = body.scrollTop + (r.top - b.top) - (b.height - r.height) / 2;
	body.scrollTop = Math.max(0, target);
},

/** 清空搜索框内容并撤掉高亮（ESC 分级用） */
clearSearchQuery(this: NavDockHost) {
	if (this.searchInput) this.searchInput.value = '';
	this.runSearch('');
},
};
