import { Plugin, TAbstractFile, TFile } from "obsidian";
import { WakaTimeSettings, DEFAULT_SETTINGS } from "./src/settings";
import { Storage } from "./src/storage";
import { Tracker } from "./src/tracker";
import { renderCard, parseBlockParams } from "./src/renderer";
import { WakaTimeSettingTab } from "./src/setting-tab";

export default class WakaTimePlugin extends Plugin {
	settings: WakaTimeSettings;
	storage: Storage;
	tracker: Tracker;
	private saveInterval: number | null = null;

	async onload() {
		await this.loadSettings();

		const pluginDir = `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
		this.storage = new Storage(this.app.vault, pluginDir);
		await this.storage.init();

		this.tracker = new Tracker(this.app.workspace, this.storage, this.settings);
		this.tracker.start();

		// Register markdown code block processor
		this.registerMarkdownCodeBlockProcessor("wakatime", (source, el, ctx) => {
			const params = parseBlockParams(source);
			renderCard(params, this.storage, this.settings, this.app.workspace, el, ctx);
		});

		// Auto-save DB every 60 seconds
		this.saveInterval = window.setInterval(() => {
			this.storage.save();
		}, 60000);

		// Save on unload
		this.register(() => {
			if (this.saveInterval) {
				window.clearInterval(this.saveInterval);
			}
			this.tracker.stop();
			this.storage.save();
			this.storage.close();
		});

		this.addSettingTab(new WakaTimeSettingTab(this.app, this));
	}

	onunload() {
		// Cleanup handled by register
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.tracker.updateSettings(this.settings);
	}
}
