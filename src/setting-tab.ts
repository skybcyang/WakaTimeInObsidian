import { App, PluginSettingTab, Setting } from "obsidian";
import WakaTimePlugin from "../main";

export class WakaTimeSettingTab extends PluginSettingTab {
	plugin: WakaTimePlugin;

	constructor(app: App, plugin: WakaTimePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Enable tracking")
			.setDesc("Turn on/off activity tracking.")
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.enabled).onChange(async (value) => {
					this.plugin.settings.enabled = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Daily goal (minutes)")
			.setDesc("Your daily active time goal, shown in stat cards.")
			.addSlider((slider) =>
				slider
					.setLimits(0, 300, 15)
					.setValue(this.plugin.settings.dailyGoalMinutes)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.dailyGoalMinutes = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Heartbeat interval (seconds)")
			.setDesc("How often to record active time while you are editing.")
			.addSlider((slider) =>
				slider
					.setLimits(10, 300, 10)
					.setValue(this.plugin.settings.heartbeatIntervalSeconds)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.heartbeatIntervalSeconds = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Idle timeout (minutes)")
			.setDesc("Pause tracking after this many minutes of inactivity.")
			.addSlider((slider) =>
				slider
					.setLimits(1, 30, 1)
					.setValue(this.plugin.settings.idleTimeoutMinutes)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.idleTimeoutMinutes = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Exclude paths")
			.setDesc("Comma-separated list of path prefixes to exclude from tracking.")
			.addTextArea((text) =>
				text
					.setValue(this.plugin.settings.excludePaths.join(", "))
					.onChange(async (value) => {
						this.plugin.settings.excludePaths = value
							.split(",")
							.map((s) => s.trim())
							.filter(Boolean);
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Data retention (days)")
			.setDesc("How many days of raw event history to keep. Aggregated stats are kept forever.")
			.addSlider((slider) =>
				slider
					.setLimits(30, 1095, 30)
					.setValue(this.plugin.settings.retentionDays)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.retentionDays = value;
						await this.plugin.saveSettings();
					})
			);
	}
}
