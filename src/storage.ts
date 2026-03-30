import { TFile, Vault } from "obsidian";
import initSqlJs, { Database, SqlJsStatic } from "sql.js";

const DB_FILENAME = "stats.db";

export interface EventRecord {
	id?: number;
	timestamp: number;
	filePath: string;
	eventType: "open" | "edit" | "active" | "close";
	duration: number;
	deltaChars: number;
}

export interface DailyStat {
	date: string;
	totalSeconds: number;
	filesOpened: number;
	filesEdited: number;
	totalDeltaChars: number;
	charsAdded: number;
	charsDeleted: number;
}

export interface FileStat {
	filePath: string;
	totalSeconds: number;
	lastActive: number;
	totalDeltaChars: number;
}

export interface YearlyStat {
	year: number;
	totalSeconds: number;
	filesOpened: number;
	filesEdited: number;
	totalDeltaChars: number;
	charsAdded: number;
	charsDeleted: number;
}

export interface MonthlyStat {
	month: string; // YYYY-MM
	totalSeconds: number;
}

export interface WeeklyStat {
	week: string; // YYYY-WNN
	totalSeconds: number;
	filesOpened: number;
	filesEdited: number;
}

export class Storage {
	private vault: Vault;
	private pluginDir: string;
	private SQL: SqlJsStatic | null = null;
	private db: Database | null = null;

	constructor(vault: Vault, pluginDir: string) {
		this.vault = vault;
		this.pluginDir = pluginDir;
	}

	async init() {
		const wasmPath = `${this.pluginDir}/sql-wasm.wasm`;
		const wasmBinary = await this.vault.adapter.readBinary(wasmPath);

		this.SQL = await initSqlJs({
			wasmBinary: wasmBinary,
		});

		const dbPath = `${this.pluginDir}/${DB_FILENAME}`;
		const adapter = this.vault.adapter;
		if (await adapter.exists(dbPath)) {
			const binary = await adapter.readBinary(dbPath);
			const arr = new Uint8Array(binary);
			this.db = new this.SQL.Database(arr);
		} else {
			this.db = new this.SQL.Database();
		}

		this.ensureSchema();
	}

	private ensureSchema() {
		if (!this.db) return;
		this.db.run(`
			CREATE TABLE IF NOT EXISTS events (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				timestamp INTEGER NOT NULL,
				file_path TEXT NOT NULL,
				event_type TEXT NOT NULL,
				duration INTEGER DEFAULT 0,
				delta_chars INTEGER DEFAULT 0
			);
			CREATE INDEX IF NOT EXISTS idx_events_time ON events(timestamp);
			CREATE INDEX IF NOT EXISTS idx_events_file ON events(file_path);

			CREATE TABLE IF NOT EXISTS daily_stats (
				date TEXT PRIMARY KEY,
				total_seconds INTEGER DEFAULT 0,
				files_opened INTEGER DEFAULT 0,
				files_edited INTEGER DEFAULT 0,
				total_delta_chars INTEGER DEFAULT 0
			);

			CREATE TABLE IF NOT EXISTS file_stats (
				file_path TEXT PRIMARY KEY,
				total_seconds INTEGER DEFAULT 0,
				last_active INTEGER,
				total_delta_chars INTEGER DEFAULT 0
			);
		`);
	}

	async save() {
		if (!this.db) return;
		const data = this.db.export();
		const dbPath = `${this.pluginDir}/${DB_FILENAME}`;
		await this.vault.adapter.writeBinary(dbPath, data.buffer as ArrayBuffer);
	}

	insertEvent(record: EventRecord) {
		if (!this.db) return;
		this.db.run(
			`INSERT INTO events (timestamp, file_path, event_type, duration, delta_chars)
			 VALUES (?, ?, ?, ?, ?)`,
			[record.timestamp, record.filePath, record.eventType, record.duration, record.deltaChars]
		);
	}

	updateFileStats(filePath: string, duration: number, deltaChars: number, lastActive: number) {
		if (!this.db) return;
		this.db.run(
			`INSERT INTO file_stats (file_path, total_seconds, last_active, total_delta_chars)
			 VALUES (?, ?, ?, ?)
			 ON CONFLICT(file_path) DO UPDATE SET
				 total_seconds = total_seconds + excluded.total_seconds,
				 last_active = excluded.last_active,
				 total_delta_chars = total_delta_chars + excluded.total_delta_chars`,
			[filePath, duration, lastActive, deltaChars]
		);
	}

	upsertDailyStat(date: string, totalSeconds: number, filesOpened: number, filesEdited: number, totalDeltaChars: number) {
		if (!this.db) return;
		this.db.run(
			`INSERT INTO daily_stats (date, total_seconds, files_opened, files_edited, total_delta_chars)
			 VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT(date) DO UPDATE SET
				 total_seconds = total_seconds + excluded.total_seconds,
				 files_opened = files_opened + excluded.files_opened,
				 files_edited = files_edited + excluded.files_edited,
				 total_delta_chars = total_delta_chars + excluded.total_delta_chars`,
			[date, totalSeconds, filesOpened, filesEdited, totalDeltaChars]
		);
	}

	getDailyStats(days: number): DailyStat[] {
		if (!this.db) return [];
		const stmt = this.db.prepare(
			`SELECT 
				date(datetime(timestamp / 1000, 'unixepoch', 'localtime')) as date,
				COALESCE(SUM(duration), 0) as total_seconds,
				COUNT(DISTINCT CASE WHEN event_type = 'open' THEN file_path END) as files_opened,
				COUNT(DISTINCT CASE WHEN event_type = 'edit' THEN file_path END) as files_edited,
				COALESCE(SUM(delta_chars), 0) as total_delta_chars,
				COALESCE(SUM(CASE WHEN delta_chars > 0 THEN delta_chars ELSE 0 END), 0) as chars_added,
				COALESCE(SUM(CASE WHEN delta_chars < 0 THEN delta_chars ELSE 0 END), 0) as chars_deleted
			 FROM events
			 WHERE date(datetime(timestamp / 1000, 'unixepoch', 'localtime')) >= date('now', '-${days} days')
			 GROUP BY date(datetime(timestamp / 1000, 'unixepoch', 'localtime'))
			 ORDER BY date ASC`
		);
		const results: DailyStat[] = [];
		while (stmt.step()) {
			const row = stmt.getAsObject();
			results.push({
				date: row.date as string,
				totalSeconds: row.total_seconds as number,
				filesOpened: row.files_opened as number,
				filesEdited: row.files_edited as number,
				totalDeltaChars: row.total_delta_chars as number,
				charsAdded: row.chars_added as number,
				charsDeleted: row.chars_deleted as number,
			});
		}
		stmt.free();
		return results;
	}

	getTodayStats(): DailyStat | null {
		if (!this.db) return null;
		const stmt = this.db.prepare(
			`SELECT 
				date('now', 'localtime') as date,
				COALESCE(SUM(duration), 0) as total_seconds,
				COUNT(DISTINCT CASE WHEN event_type = 'open' THEN file_path END) as files_opened,
				COUNT(DISTINCT CASE WHEN event_type = 'edit' THEN file_path END) as files_edited,
				COALESCE(SUM(delta_chars), 0) as total_delta_chars,
				COALESCE(SUM(CASE WHEN delta_chars > 0 THEN delta_chars ELSE 0 END), 0) as chars_added,
				COALESCE(SUM(CASE WHEN delta_chars < 0 THEN delta_chars ELSE 0 END), 0) as chars_deleted
			 FROM events
			 WHERE date(datetime(timestamp / 1000, 'unixepoch', 'localtime')) = date('now', 'localtime')`
		);
		if (stmt.step()) {
			const row = stmt.getAsObject();
			stmt.free();
			return {
				date: row.date as string,
				totalSeconds: row.total_seconds as number,
				filesOpened: row.files_opened as number,
				filesEdited: row.files_edited as number,
				totalDeltaChars: row.total_delta_chars as number,
				charsAdded: row.chars_added as number,
				charsDeleted: row.chars_deleted as number,
			};
		}
		stmt.free();
		return null;
	}

	getTodayFileStats(limit: number = 20): FileStat[] {
		if (!this.db) return [];
		const stmt = this.db.prepare(
			`SELECT file_path, SUM(duration) as total_seconds, MAX(timestamp) as last_active, SUM(delta_chars) as total_delta_chars
			 FROM events
			 WHERE date(datetime(timestamp / 1000, 'unixepoch', 'localtime')) = date('now', 'localtime')
			   AND event_type IN ('active', 'close')
			 GROUP BY file_path
			 ORDER BY total_seconds DESC
			 LIMIT ?`,
			[limit]
		);
		const results: FileStat[] = [];
		while (stmt.step()) {
			const row = stmt.getAsObject();
			results.push({
				filePath: row.file_path as string,
				totalSeconds: row.total_seconds as number,
				lastActive: row.last_active as number,
				totalDeltaChars: row.total_delta_chars as number,
			});
		}
		stmt.free();
		return results;
	}

	getTopFiles(limit: number): FileStat[] {
		if (!this.db) return [];
		// Aggregate from events table to ensure data is always available
		const stmt = this.db.prepare(
			`SELECT file_path, SUM(duration) as total_seconds, MAX(timestamp) as last_active, SUM(delta_chars) as total_delta_chars
			 FROM events
			 WHERE event_type IN ('active', 'close')
			 GROUP BY file_path
			 ORDER BY total_seconds DESC
			 LIMIT ?`,
			[limit]
		);
		const results: FileStat[] = [];
		while (stmt.step()) {
			const row = stmt.getAsObject();
			results.push({
				filePath: row.file_path as string,
				totalSeconds: row.total_seconds as number,
				lastActive: row.last_active as number,
				totalDeltaChars: row.total_delta_chars as number,
			});
		}
		stmt.free();
		return results;
	}

	getYearlyStats(year: number): YearlyStat | null {
		if (!this.db) return null;
		const stmt = this.db.prepare(
			`SELECT 
				? as year,
				COALESCE(SUM(duration), 0) as total_seconds,
				COUNT(DISTINCT CASE WHEN event_type = 'open' THEN file_path END) as files_opened,
				COUNT(DISTINCT CASE WHEN event_type = 'edit' THEN file_path END) as files_edited,
				COALESCE(SUM(delta_chars), 0) as total_delta_chars,
				COALESCE(SUM(CASE WHEN delta_chars > 0 THEN delta_chars ELSE 0 END), 0) as chars_added,
				COALESCE(SUM(CASE WHEN delta_chars < 0 THEN delta_chars ELSE 0 END), 0) as chars_deleted
			 FROM events
			 WHERE strftime('%Y', datetime(timestamp / 1000, 'unixepoch', 'localtime')) = ?`,
			[String(year), String(year)]
		);
		if (stmt.step()) {
			const row = stmt.getAsObject();
			stmt.free();
			return {
				year: row.year as number,
				totalSeconds: row.total_seconds as number,
				filesOpened: row.files_opened as number,
				filesEdited: row.files_edited as number,
				totalDeltaChars: row.total_delta_chars as number,
				charsAdded: row.chars_added as number,
				charsDeleted: row.chars_deleted as number,
			};
		}
		stmt.free();
		return null;
	}

	getMonthlyStats(year: number): MonthlyStat[] {
		if (!this.db) return [];
		const stmt = this.db.prepare(
			`SELECT 
				strftime('%Y-%m', datetime(timestamp / 1000, 'unixepoch', 'localtime')) as month,
				COALESCE(SUM(duration), 0) as total_seconds
			 FROM events
			 WHERE strftime('%Y', datetime(timestamp / 1000, 'unixepoch', 'localtime')) = ?
			 GROUP BY strftime('%Y-%m', datetime(timestamp / 1000, 'unixepoch', 'localtime'))
			 ORDER BY month ASC`,
			[String(year)]
		);
		const results: MonthlyStat[] = [];
		while (stmt.step()) {
			const row = stmt.getAsObject();
			results.push({
				month: row.month as string,
				totalSeconds: row.total_seconds as number,
			});
		}
		stmt.free();
		return results;
	}

	getWeeklyStats(weeks: number): WeeklyStat[] {
		if (!this.db) return [];
		const stmt = this.db.prepare(
			`SELECT 
				strftime('%Y-W%W', datetime(timestamp / 1000, 'unixepoch', 'localtime')) as week,
				COALESCE(SUM(duration), 0) as total_seconds,
				COUNT(DISTINCT CASE WHEN event_type = 'open' THEN file_path END) as files_opened,
				COUNT(DISTINCT CASE WHEN event_type = 'edit' THEN file_path END) as files_edited
			 FROM events
			 WHERE datetime(timestamp / 1000, 'unixepoch', 'localtime') >= datetime('now', '-${weeks * 7} days')
			 GROUP BY week
			 ORDER BY week ASC`
		);
		const results: WeeklyStat[] = [];
		while (stmt.step()) {
			const row = stmt.getAsObject();
			results.push({
				week: row.week as string,
				totalSeconds: row.total_seconds as number,
				filesOpened: row.files_opened as number,
				filesEdited: row.files_edited as number,
			});
		}
		stmt.free();
		return results;
	}

	getYearlyTopFiles(year: number, limit: number): FileStat[] {
		if (!this.db) return [];
		const stmt = this.db.prepare(
			`SELECT file_path, SUM(duration) as total_seconds, MAX(timestamp) as last_active, SUM(delta_chars) as total_delta_chars
			 FROM events
			 WHERE strftime('%Y', datetime(timestamp / 1000, 'unixepoch', 'localtime')) = ?
			   AND event_type IN ('active', 'close')
			 GROUP BY file_path
			 ORDER BY total_seconds DESC
			 LIMIT ?`,
			[String(year), limit]
		);
		const results: FileStat[] = [];
		while (stmt.step()) {
			const row = stmt.getAsObject();
			results.push({
				filePath: row.file_path as string,
				totalSeconds: row.total_seconds as number,
				lastActive: row.last_active as number,
				totalDeltaChars: row.total_delta_chars as number,
			});
		}
		stmt.free();
		return results;
	}

	cleanupOldEvents(retentionDays: number) {
		if (!this.db) return;
		this.db.run(
			`DELETE FROM events WHERE timestamp < strftime('%s','now') * 1000 - ? * 86400000`,
			[retentionDays]
		);
	}

	close() {
		if (this.db) {
			this.db.close();
			this.db = null;
		}
	}
}
