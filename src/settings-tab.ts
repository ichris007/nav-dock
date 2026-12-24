/*
 * 设置页（声明式）。
 *
 * 所有面向用户的字符串都取自 this.plugin.uiStrings()（见 i18n.ts），
 * 这个文件里不写死任何一种语言。切语言后调用 this.update() 整页重画。
 *
 * 为什么用 getSettingDefinitions()（Obsidian 1.13+ 的声明式设置 API）：
 *   - 设置项会进 Obsidian 设置搜索（旧 display() 在 1.13+ 搜不到）；
 *   - display() 已标记 @deprecated，社区审核会报 Warning。
 * 每一行仍用 render 回调构建原来的 Setting 组合：控件的交互（文件模糊筛选、
 * 图标点选器、即时生效）与旧版逐项一致，name/desc 供搜索索引。
 * ⚠ minAppVersion 因此提到 1.13.0（旧版没有声明式 API）。
 */
import { PluginSettingTab, Notice, setIcon, debounce, type App, type SettingDefinitionItem } from 'obsidian';
import { DEFAULT_SETTINGS } from './constants';
import { attachFileSuggest } from './file-suggest';
import { IconPickerModal, iconDisplayName } from './icon-picker';
import type { NavDockHost } from './types';

export class NavDockSettingTab extends PluginSettingTab {
	plugin: NavDockHost;

	constructor(app: App, plugin: NavDockHost) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const plugin = this.plugin;
		const app = this.app;
		const S = plugin.uiStrings();

		return [
			// ---------- 界面语言（放第一项：切换后整页按新语言重画） ----------
			{
				name: S.setLanguage,
				desc: S.setLanguageDesc,
				render: (setting) => {
					setting.setName(S.setLanguage).setDesc(S.setLanguageDesc).addDropdown((dd) =>
						dd
							.addOption('auto', S.langAuto)
							.addOption('zh', S.langZh)
							.addOption('en', S.langEn)
							.setValue(plugin.settings.language || 'auto')
							.onChange(async (value) => {
								await plugin.setLanguage(value);
								this.update();   // 用新语言重画整页
							})
					);
				},
			},

			// ---------- 导航文档（输入即筛选） ----------
			{
				name: S.setNote,
				desc: S.setNoteDesc,
				render: (setting) => {
					setting.setName(S.setNote).setDesc(S.setNoteDesc);
					setting
						.addText((text) => {
							text
								.setPlaceholder(S.setNotePlaceholder)
								.setValue(plugin.settings.notePath);

							attachFileSuggest(app, text.inputEl, async (file) => {
								plugin.settings.notePath = file.path;
								text.setValue(file.path);
								await plugin.saveSettings();
							});

							// 手输时不要每个字符都写盘
							const saveSoon =
								typeof debounce === 'function'
									? debounce(() => { void plugin.saveSettings(); }, 400)
									: () => { void plugin.saveSettings(); };
							text.onChange((value) => {
								plugin.settings.notePath = value;
								saveSoon();
							});
						})
						.addButton((btn) =>
							btn.setButtonText(S.btnUseCurrent).onClick(async () => {
								const file = app.workspace.getActiveFile();
								if (!file) {
									new Notice(S.noticeNoActiveFile);
									return;
								}
								plugin.settings.notePath = file.path;
								await plugin.saveSettings();
								this.update();
							})
						);
				},
			},

			// ---------- 打开方式 ----------
			{
				name: S.setTrigger,
				desc: S.setTriggerDesc,
				render: (setting) => {
					setting.setName(S.setTrigger).setDesc(S.setTriggerDesc).addDropdown((dd) =>
						dd
							.addOption('hover', S.optHover)
							.addOption('click', S.optClick)
							.setValue(plugin.settings.trigger)
							.onChange(async (value) => {
								await plugin.setTrigger(value === 'click' ? 'click' : 'hover');
							})
					);
				},
			},

			// ---------- 图标（点选） ----------
			{
				name: S.setIconName,
				desc: S.setIconDesc(iconDisplayName(plugin.settings.icon)),
				render: (setting) => {
					setting
						.setName(S.setIconName)
						.setDesc(S.setIconDesc(iconDisplayName(plugin.settings.icon)));

					// 当前图标的预览，选完立刻换
					const iconPreview = setting.controlEl.createDiv({ cls: 'nav-dock-icon-preview' });
					setIcon(iconPreview, plugin.settings.icon);

					setting.addButton((btn) =>
						btn.setButtonText(S.btnPickIcon).onClick(() => {
							new IconPickerModal(app, plugin.settings.icon, async (id) => {
								plugin.settings.icon = id;
								await plugin.saveSettings();
								plugin.refreshRibbonIcon();
								setIcon(iconPreview, id);
								setting.setDesc(S.setIconDesc(iconDisplayName(id)));
							}, S).open();
						})
					);
				},
			},

			// ---------- 提示文字 ----------
			{
				name: S.setLabel,
				desc: S.setLabelDesc,
				render: (setting) => {
					setting.setName(S.setLabel).setDesc(S.setLabelDesc).addText((text) =>
						text
							.setPlaceholder(S.setLabelPlaceholder)
							.setValue(plugin.settings.label)
							.onChange(async (value) => {
								plugin.settings.label = value.trim();
								await plugin.saveSettings();
								plugin.refreshRibbonIcon();
							})
					);
				},
			},

			// ---------- 浮层宽度 ----------
			{
				name: S.setWidth,
				desc: S.setWidthDesc,
				render: (setting) => {
					setting.setName(S.setWidth).setDesc(S.setWidthDesc).addSlider((slider) =>
						slider
							.setLimits(280, 720, 10)
							.setValue(plugin.settings.width)
							.onChange(async (value) => {
								plugin.settings.width = value;
								await plugin.saveSettings();
								plugin.applySize();
								plugin.reposition();
							})
					);
				},
			},

			// ---------- 高度自适应上限 ----------
			{
				name: S.setMaxHeight,
				desc: S.setMaxHeightDesc,
				render: (setting) => {
					setting
						.setName(S.setMaxHeight)
						.setDesc(S.setMaxHeightDesc)
						.addSlider((slider) =>
							slider
								.setLimits(40, 95, 1)
								.setValue(plugin.settings.maxHeightVh)
								.onChange(async (value) => {
									plugin.settings.maxHeightVh = value;
									await plugin.saveSettings();
									plugin.applySize();
									plugin.reposition();
								})
						)
						.addButton((btn) =>
							btn.setButtonText(S.btnAutoHeight).onClick(async () => {
								plugin.settings.height = 0;
								await plugin.saveSettings();
								plugin.applySize();
								plugin.reposition();
							})
						);
				},
			},

			// ---------- 重置尺寸 ----------
			{
				name: S.setResetSize,
				desc: S.setResetSizeDesc(DEFAULT_SETTINGS.width),
				render: (setting) => {
					setting
						.setName(S.setResetSize)
						.setDesc(S.setResetSizeDesc(DEFAULT_SETTINGS.width))
						.addButton((btn) =>
							btn.setButtonText(S.btnReset).onClick(async () => {
								plugin.settings.width = DEFAULT_SETTINGS.width;
								plugin.settings.height = 0;
								await plugin.saveSettings();
								plugin.applySize();
								plugin.reposition();
								this.update();
							})
						);
				},
			},

			// ---------- 显示标题栏 ----------
			{
				name: S.setShowHeader,
				desc: S.setShowHeaderDesc,
				render: (setting) => {
					setting.setName(S.setShowHeader).setDesc(S.setShowHeaderDesc).addToggle((toggle) =>
						toggle.setValue(plugin.settings.showHeader).onChange(async (value) => {
							plugin.settings.showHeader = value;
							await plugin.saveSettings();
							plugin.syncSearchBar();
						})
					);
				},
			},

			// ---------- 显示文档搜索栏 ----------
			{
				name: S.setShowSearch,
				desc: S.setShowSearchDesc,
				render: (setting) => {
					setting.setName(S.setShowSearch).setDesc(S.setShowSearchDesc).addToggle((toggle) =>
						toggle.setValue(plugin.settings.showSearch).onChange(async (value) => {
							plugin.settings.showSearch = value;
							await plugin.saveSettings();
							plugin.syncSearchBar();
						})
					);
				},
			},

			// ---------- 双链打开位置 ----------
			{
				name: S.setLinkMode,
				desc: S.setLinkModeDesc,
				render: (setting) => {
					setting.setName(S.setLinkMode).setDesc(S.setLinkModeDesc).addDropdown((dd) =>
						dd
							.addOption('new-tab', S.optNewTab)
							.addOption('current-tab', S.optCurrentTab)
							.setValue(plugin.settings.linkOpenMode)
							.onChange(async (value) => {
								plugin.settings.linkOpenMode = value === 'current-tab' ? 'current-tab' : 'new-tab';
								await plugin.saveSettings();
							})
					);
				},
			},

			// ---------- 点击链接后收起 ----------
			{
				name: S.setCloseOnLink,
				desc: S.setCloseOnLinkDesc,
				render: (setting) => {
					setting.setName(S.setCloseOnLink).setDesc(S.setCloseOnLinkDesc).addToggle((toggle) =>
						toggle.setValue(plugin.settings.closeOnLink).onChange(async (value) => {
							plugin.settings.closeOnLink = value;
							await plugin.saveSettings();
						})
					);
				},
			},
		];
	}
}
