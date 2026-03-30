export interface HeatmapCell {
	date: string;
	value: number;
	label: string;
}

export interface HeatmapData {
	cells: HeatmapCell[];
	maxValue: number;
	startDate: string;
	endDate: string;
}

// Generate heatmap data from daily stats
export function generateHeatmapData(
	stats: Array<{ date: string; totalSeconds: number }>,
	days: number
): HeatmapData {
	const endDate = new Date();
	const startDate = new Date();
	startDate.setDate(startDate.getDate() - days + 1);

	const dateMap = new Map(stats.map((s) => [s.date, s.totalSeconds]));
	const cells: HeatmapCell[] = [];
	let maxValue = 0;

	for (let i = 0; i < days; i++) {
		const d = new Date(startDate);
		d.setDate(d.getDate() + i);
		const dateStr = d.toLocaleDateString("en-CA");
		const value = dateMap.get(dateStr) || 0;
		maxValue = Math.max(maxValue, value);

		cells.push({
			date: dateStr,
			value,
			label: formatDuration(value),
		});
	}

	return {
		cells,
		maxValue,
		startDate: startDate.toLocaleDateString("en-CA"),
		endDate: endDate.toLocaleDateString("en-CA"),
	};
}

function formatDuration(seconds: number): string {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	if (h > 0) return `${h}h ${m}m`;
	if (m > 0) return `${m}m`;
	return "0m";
}

// Get color intensity based on value (0-4 levels like GitHub)
export function getHeatmapLevel(value: number, maxValue: number): number {
	if (value === 0) return 0;
	if (maxValue === 0) return 1;
	const ratio = value / maxValue;
	if (ratio <= 0.25) return 1;
	if (ratio <= 0.5) return 2;
	if (ratio <= 0.75) return 3;
	return 4;
}

// Render GitHub-style contribution heatmap
export function renderHeatmap(
	container: HTMLElement,
	data: HeatmapData,
	accentColor: string
): void {
	const weeks: HeatmapCell[][] = [];
	let currentWeek: HeatmapCell[] = [];

	// Group cells by week
	for (const cell of data.cells) {
		const date = new Date(cell.date);
		const dayOfWeek = date.getDay();

		if (dayOfWeek === 0 && currentWeek.length > 0) {
			weeks.push(currentWeek);
			currentWeek = [];
		}
		currentWeek.push(cell);
	}
	if (currentWeek.length > 0) {
		// Pad the first week
		while (currentWeek.length < 7) {
			currentWeek.unshift({ date: "", value: -1, label: "" });
		}
		weeks.push(currentWeek);
	}

	const heatmapEl = container.createDiv({ cls: "wakatime-heatmap" });

	// Month labels
	const monthRow = heatmapEl.createDiv({ cls: "wakatime-heatmap-months" });
	const months = getMonthLabels(data.cells);
	for (const m of months) {
		monthRow.createDiv({ cls: "wakatime-heatmap-month", text: m });
	}

	// Grid container
	const gridContainer = heatmapEl.createDiv({ cls: "wakatime-heatmap-grid-container" });

	// Day labels
	const dayLabels = gridContainer.createDiv({ cls: "wakatime-heatmap-day-labels" });
	const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
	for (let i = 0; i < 7; i += 2) {
		dayLabels.createDiv({ cls: "wakatime-heatmap-day-label", text: dayNames[i] });
	}

	// Heatmap grid
	const grid = gridContainer.createDiv({ cls: "wakatime-heatmap-grid" });
	for (const week of weeks) {
		const weekEl = grid.createDiv({ cls: "wakatime-heatmap-week" });
		for (const cell of week) {
			if (cell.value < 0) {
				weekEl.createDiv({ cls: "wakatime-heatmap-cell empty" });
			} else {
				const level = getHeatmapLevel(cell.value, data.maxValue);
				const cellEl = weekEl.createDiv({
					cls: `wakatime-heatmap-cell level-${level}`,
				});
				cellEl.setAttribute("data-date", cell.date);
				cellEl.setAttribute("data-value", cell.label);
				cellEl.title = `${cell.date}: ${cell.label}`;
			}
		}
	}

	// Legend
	const legendEl = heatmapEl.createDiv({ cls: "wakatime-heatmap-legend" });
	legendEl.createSpan({ cls: "wakatime-heatmap-legend-label", text: "Less" });
	for (let i = 0; i <= 4; i++) {
		legendEl.createDiv({ cls: `wakatime-heatmap-cell level-${i}` });
	}
	legendEl.createSpan({ cls: "wakatime-heatmap-legend-label", text: "More" });
}

function getMonthLabels(cells: HeatmapCell[]): string[] {
	const months: string[] = [];
	let lastMonth = "";
	for (const cell of cells) {
		if (!cell.date) continue;
		const month = cell.date.slice(0, 7); // YYYY-MM
		if (month !== lastMonth) {
			const monthName = new Date(cell.date).toLocaleDateString("en-US", {
				month: "short",
			});
			months.push(monthName);
			lastMonth = month;
		}
	}
	return months;
}
