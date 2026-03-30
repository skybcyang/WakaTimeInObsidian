import { MarkdownPostProcessorContext, Workspace } from "obsidian";
import { Storage, DailyStat, FileStat, YearlyStat, MonthlyStat, WeeklyStat } from "./storage";
import { WakaTimeSettings } from "./settings";
import { Chart, BarController, BarElement, CategoryScale, LinearScale, Title, Tooltip, Legend } from "chart.js";
import { generateHeatmapData, renderHeatmap } from "./heatmap";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Title, Tooltip, Legend);

interface BlockParams {
	view: "today" | "range" | "summary";
	days?: number;
}

export function parseBlockParams(source: string): BlockParams {
	const lines = source.split("\n").map((l) => l.trim()).filter(Boolean);
	const params: BlockParams = { view: "today" };
	for (const line of lines) {
		const [key, value] = line.split(":").map((s) => s.trim());
		if (key === "view") {
			params.view = value as BlockParams["view"];
		} else if (key === "days") {
			params.days = parseInt(value, 10) || 30;
		}
	}
	return params;
}

export function renderCard(
	params: BlockParams,
	storage: Storage,
	settings: WakaTimeSettings,
	workspace: Workspace,
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext
) {
	el.empty();
	el.addClass("wakatime-card");

	switch (params.view) {
		case "today":
			renderTodayView(el, storage, settings, workspace);
			break;
		case "range":
			renderRangeView(el, storage, settings, params.days || 30);
			break;
		case "summary":
			renderSummaryView(el, storage);
			break;
		default:
			el.createEl("div", { text: `View "${params.view}" is not yet implemented.`, cls: "wakatime-empty" });
	}
}

function formatDuration(seconds: number): string {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	if (h > 0) return `${h}h ${m}m`;
	return `${m}m`;
}

function renderTodayView(el: HTMLElement, storage: Storage, settings: WakaTimeSettings, workspace: Workspace) {
	const draw = () => {
		el.empty();
		const today = storage.getTodayStats();
		const totalSeconds = today?.totalSeconds ?? 0;
		const filesOpened = today?.filesOpened ?? 0;
		const filesEdited = today?.filesEdited ?? 0;

		const goalSeconds = settings.dailyGoalMinutes * 60;
		const percent = goalSeconds > 0 ? Math.min(100, Math.round((totalSeconds / goalSeconds) * 100)) : 0;

		el.createEl("h4", { text: "Today's Activity" });

		const grid = el.createDiv({ cls: "wakatime-summary" });
		createSummaryItem(grid, formatDuration(totalSeconds), "Active Time");
		createSummaryItem(grid, String(filesOpened), "Files Opened");
		createSummaryItem(grid, String(filesEdited), "Files Edited");
		createSummaryItem(grid, "+" + String(today?.charsAdded ?? 0), "Chars Added");
		createSummaryItem(grid, String(today?.charsDeleted ?? 0), "Chars Deleted");

		if (goalSeconds > 0) {
			const progressWrap = el.createDiv({ cls: "wakatime-progress-wrap" });
			progressWrap.createEl("div", { cls: "wakatime-progress-label", text: `Daily Goal: ${settings.dailyGoalMinutes} min (${percent}%)` });
			const barBg = progressWrap.createDiv({ cls: "wakatime-progress-bar-bg" });
			const barFill = barBg.createDiv({ cls: "wakatime-progress-bar-fill" });
			barFill.style.width = `${percent}%`;
		}

		const todayFiles = storage.getTodayFileStats(20);
		if (todayFiles.length > 0) {
			const listTitle = el.createEl("h5", { text: "Files Today" });
			listTitle.style.marginTop = "1em";
			const listEl = el.createEl("ul", { cls: "wakatime-file-list" });
			for (const f of todayFiles) {
				const li = listEl.createEl("li");
				li.setText(`${f.filePath} — ${formatDuration(f.totalSeconds)}`);
			}
		}
	};

	draw();

	// Refresh every 30 seconds while element is in DOM
	const intervalId = window.setInterval(() => {
		if (!el.isConnected) {
			window.clearInterval(intervalId);
			workspace.offref(leafRef);
			return;
		}
		draw();
	}, 30000);

	// Refresh immediately when switching documents
	const leafRef = workspace.on("active-leaf-change", () => {
		if (!el.isConnected) {
			workspace.offref(leafRef);
			window.clearInterval(intervalId);
			return;
		}
		draw();
	});
}

// Unified range view: bar chart for ≤30 days, heatmap for >30 days
function renderRangeView(el: HTMLElement, storage: Storage, settings: WakaTimeSettings, days: number) {
	const stats = storage.getDailyStats(days);
	if (stats.length === 0) {
		el.createEl("div", { text: "No data yet. Start editing to see your stats!", cls: "wakatime-empty" });
		return;
	}

	const totalSeconds = stats.reduce((sum, s) => sum + s.totalSeconds, 0);
	const totalFilesOpened = stats.reduce((sum, s) => sum + s.filesOpened, 0);
	const totalFilesEdited = stats.reduce((sum, s) => sum + s.filesEdited, 0);

	el.createEl("h4", { text: `Last ${days} Days` });

	const container = el.createDiv({ cls: "wakatime-summary" });
	createSummaryItem(container, formatDuration(totalSeconds), "Total Time");
	createSummaryItem(container, String(totalFilesOpened), "Files Opened");
	createSummaryItem(container, String(totalFilesEdited), "Files Edited");
	createSummaryItem(container, "+" + String(stats.reduce((sum, s) => sum + s.charsAdded, 0)), "Chars Added");
	createSummaryItem(container, String(stats.reduce((sum, s) => sum + s.charsDeleted, 0)), "Chars Deleted");

	const accentColor = getComputedStyle(el).getPropertyValue("--text-accent") || "#7f6df2";

	if (days <= 30) {
		// Bar chart for short range
		renderBarChart(el, stats, days, accentColor);
	} else {
		// Heatmap for long range
		const heatmapData = generateHeatmapData(stats, days);
		renderHeatmap(el, heatmapData, accentColor);
	}
}

function renderBarChart(el: HTMLElement, stats: DailyStat[], days: number, accentColor: string) {
	const chartContainer = el.createDiv({ cls: "wakatime-chart-container" });
	const canvas = chartContainer.createEl("canvas");

	// Fill gaps
	const labels: string[] = [];
	const data: number[] = [];
	const map = new Map(stats.map((s) => [s.date, s.totalSeconds]));
	for (let i = days - 1; i >= 0; i--) {
		const d = new Date();
		d.setDate(d.getDate() - i);
		const dateStr = d.toLocaleDateString("en-CA");
		labels.push(dateStr.slice(5));
		data.push(map.get(dateStr) ?? 0);
	}

	window.setTimeout(() => {
		new Chart(canvas, {
			type: "bar",
			data: {
				labels,
				datasets: [
					{
						label: "Active Time (minutes)",
						data: data.map((s) => Math.round(s / 60)),
						backgroundColor: accentColor,
					},
				],
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				plugins: { legend: { display: false } },
				scales: { y: { beginAtZero: true } },
			},
		});
	}, 0);
}

function renderSummaryView(el: HTMLElement, storage: Storage) {
	const today = storage.getTodayStats();
	const topFiles = storage.getTopFiles(5);

	el.createEl("h4", { text: "Activity Summary" });

	const container = el.createDiv({ cls: "wakatime-summary" });

	const todaySeconds = today?.totalSeconds ?? 0;
	const todayFiles = today?.filesOpened ?? 0;
	const todayEdited = today?.filesEdited ?? 0;

	createSummaryItem(container, formatDuration(todaySeconds), "Today");
	createSummaryItem(container, String(todayFiles), "Files Opened");
	createSummaryItem(container, String(todayEdited), "Files Edited");

	const listTitle = el.createEl("h5", { text: "Top Files (All Time)" });
	listTitle.style.marginTop = "1em";

	if (topFiles.length > 0) {
		const listEl = el.createEl("ul", { cls: "wakatime-file-list" });
		for (const f of topFiles) {
			const li = listEl.createEl("li");
			li.setText(`${f.filePath} — ${formatDuration(f.totalSeconds)}`);
		}
	} else {
		el.createEl("div", { text: "No data yet. Start editing to build your stats!", cls: "wakatime-empty" });
	}
}

function createSummaryItem(parent: HTMLElement, value: string, label: string) {
	const item = parent.createDiv({ cls: "wakatime-summary-item" });
	item.createDiv({ cls: "value", text: value });
	item.createDiv({ cls: "label", text: label });
}
