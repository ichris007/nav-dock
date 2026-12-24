/*
 * 导航文档输入框的模糊筛选。
 *
 * 用 Obsidian 1.5+ 的公开类 AbstractInputSuggest：只实现 getSuggestions /
 * renderSuggestion / selectSuggestion，弹出层、键盘上下、blur 收起、滚动跟随
 * 全部由 Obsidian 负责，视觉与原生设置一致。筛选用 prepareFuzzySearch 对
 * file.path 打分再排序。
 */
import { AbstractInputSuggest, prepareFuzzySearch, type App, type TFile } from 'obsidian';

/* ============================================================
 * 设置页用：导航文档筛选 + 图标点选
 * ============================================================ */

/** 文件建议列表：两行（文件名 + 目录），点条目回调 */
class FileSuggest extends AbstractInputSuggest<TFile> {
	private readonly onPick: (file: TFile) => void;

	constructor(app: App, inputEl: HTMLInputElement, onPick: (file: TFile) => void) {
		super(app, inputEl);
		this.onPick = onPick;
	}

	protected getSuggestions(query: string): TFile[] {
		const files = this.app.vault.getMarkdownFiles();
		const q = (query || '').trim();

		if (!q) {
			return files
				.slice()
				.sort((a, b) => a.path.localeCompare(b.path))
				.slice(0, 40);
		}

		const prepare = prepareFuzzySearch(q);
		const scored: { file: TFile; score: number }[] = [];
		for (const file of files) {
			const match = prepare(file.path);
			if (match) scored.push({ file, score: match.score });
		}
		scored.sort((a, b) => b.score - a.score);
		return scored.slice(0, 60).map((r) => r.file);
	}

	renderSuggestion(file: TFile, el: HTMLElement): void {
		el.addClass('nav-dock-file-item');
		el.createDiv({ cls: 'nav-dock-file-name', text: file.basename });
		const dir = file.parent && file.parent.path !== '/' ? file.parent.path : '';
		if (dir) el.createDiv({ cls: 'nav-dock-file-dir', text: dir });
	}

	selectSuggestion(file: TFile): void {
		this.setValue(file.path);
		this.close();
		this.onPick(file);
	}
}

/**
 * 给输入框挂上「输入即筛选」的文件建议。
 *
 * 用 Obsidian 自己的 AbstractInputSuggest：弹出层、键盘上下、blur 收起、
 * 滚动跟随都由它负责，视觉与原生设置一致，不用手搓一套。
 */
export function attachFileSuggest(
	app: App,
	inputEl: HTMLInputElement,
	onPick: (file: TFile) => void
): FileSuggest {
	return new FileSuggest(app, inputEl, onPick);
}
