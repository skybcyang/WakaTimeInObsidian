import { TFile, Workspace, debounce } from "obsidian";
import { Storage } from "./storage";
import { WakaTimeSettings } from "./settings";

interface ActiveSession {
	filePath: string;
	startTime: number;
	lastHeartbeat: number;
	deltaChars: number;
}

export class Tracker {
	private workspace: Workspace;
	private storage: Storage;
	private settings: WakaTimeSettings;
	private currentSession: ActiveSession | null = null;
	private heartbeatTimer: number | null = null;
	private idleTimer: number | null = null;
	private lastDocLength: number = 0;
	private isIdle: boolean = false;

	constructor(workspace: Workspace, storage: Storage, settings: WakaTimeSettings) {
		this.workspace = workspace;
		this.storage = storage;
		this.settings = settings;
	}

	start() {
		this.workspace.on("active-leaf-change", this.onActiveLeafChange.bind(this));
		this.workspace.on("editor-change", this.onEditorChange.bind(this));
		window.addEventListener("blur", this.onBlur.bind(this));
		window.addEventListener("focus", this.onFocus.bind(this));

		this.heartbeatTimer = window.setInterval(() => {
			this.heartbeat();
		}, this.settings.heartbeatIntervalSeconds * 1000);

		// Initialize current leaf
		this.onActiveLeafChange();
	}

	stop() {
		if (this.heartbeatTimer) {
			window.clearInterval(this.heartbeatTimer);
			this.heartbeatTimer = null;
		}
		if (this.idleTimer) {
			window.clearTimeout(this.idleTimer);
			this.idleTimer = null;
		}
		this.flushSession();
	}

	updateSettings(settings: WakaTimeSettings) {
		this.settings = settings;
		if (this.heartbeatTimer) {
			window.clearInterval(this.heartbeatTimer);
			this.heartbeatTimer = window.setInterval(() => {
				this.heartbeat();
			}, this.settings.heartbeatIntervalSeconds * 1000);
		}
	}

	private onActiveLeafChange() {
		if (!this.settings.enabled) return;

		const leaf = this.workspace.activeLeaf;
		if (!leaf || !leaf.view) {
			this.flushSession();
			return;
		}

		// @ts-ignore
		const file: TFile | null = leaf.view.file ?? null;
		if (!file || !(file instanceof TFile)) {
			this.flushSession();
			return;
		}

		const filePath = file.path;
		if (this.isExcluded(filePath)) {
			this.flushSession();
			return;
		}

		if (this.currentSession && this.currentSession.filePath !== filePath) {
			this.flushSession();
		}

		if (!this.currentSession) {
			const now = Date.now();
			this.currentSession = {
				filePath,
				startTime: now,
				lastHeartbeat: now,
				deltaChars: 0,
			};
			this.storage.insertEvent({
				timestamp: now,
				filePath,
				eventType: "open",
				duration: 0,
				deltaChars: 0,
			});
			this.upsertDailyStat(0, 1, 0, 0);
			this.lastDocLength = file.stat.size;
		}

		this.resetIdleTimer();
	}

	private onEditorChange(editor: any) {
		if (!this.settings.enabled || this.isIdle) return;
		if (!this.currentSession) return;

		const filePath = this.currentSession.filePath;
		if (this.isExcluded(filePath)) return;

		// Estimate delta chars from editor content length change
		const currentLength = editor.getValue()?.length ?? 0;
		const delta = currentLength - this.lastDocLength;
		this.lastDocLength = currentLength;
		this.currentSession.deltaChars += delta;

		this.storage.insertEvent({
			timestamp: Date.now(),
			filePath,
			eventType: "edit",
			duration: 0,
			deltaChars: delta,
		});

		this.resetIdleTimer();
	}

	private heartbeat() {
		if (!this.settings.enabled || !this.currentSession || this.isIdle) return;

		const now = Date.now();
		const elapsed = Math.round((now - this.currentSession.lastHeartbeat) / 1000);
		if (elapsed > 0) {
			this.currentSession.lastHeartbeat = now;
			this.storage.insertEvent({
				timestamp: now,
				filePath: this.currentSession.filePath,
				eventType: "active",
				duration: elapsed,
				deltaChars: 0,
			});
			this.storage.updateFileStats(
				this.currentSession.filePath,
				elapsed,
				0,
				now
			);
			this.upsertDailyStat(elapsed, 0, 0, 0);
		}
	}

	private flushSession() {
		if (!this.currentSession) return;

		const now = Date.now();
		const elapsed = Math.round((now - this.currentSession.lastHeartbeat) / 1000);
		if (elapsed > 0) {
			this.storage.insertEvent({
				timestamp: now,
				filePath: this.currentSession.filePath,
				eventType: "close",
				duration: elapsed,
				deltaChars: 0,
			});
			this.storage.updateFileStats(
				this.currentSession.filePath,
				elapsed,
				this.currentSession.deltaChars,
				now
			);
			this.upsertDailyStat(elapsed, 0, this.currentSession.deltaChars > 0 ? 1 : 0, this.currentSession.deltaChars);
		}

		this.currentSession = null;
	}

	private upsertDailyStat(duration: number, filesOpened: number, filesEdited: number, totalDeltaChars: number = 0) {
		const date = new Date().toLocaleDateString("en-CA");
		this.storage.upsertDailyStat(date, duration, filesOpened, filesEdited, totalDeltaChars);
	}

	private isExcluded(filePath: string): boolean {
		return this.settings.excludePaths.some((p) => filePath.startsWith(p));
	}

	private resetIdleTimer() {
		if (this.idleTimer) {
			window.clearTimeout(this.idleTimer);
		}
		this.isIdle = false;
		this.idleTimer = window.setTimeout(() => {
			this.isIdle = true;
			this.flushSession();
		}, this.settings.idleTimeoutMinutes * 60 * 1000);
	}

	private onBlur() {
		this.isIdle = true;
		this.flushSession();
	}

	private onFocus() {
		this.isIdle = false;
		this.resetIdleTimer();
		this.onActiveLeafChange();
	}
}
