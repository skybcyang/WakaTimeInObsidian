export interface WakaTimeSettings {
	enabled: boolean;
	excludePaths: string[];
	retentionDays: number;
	dailyGoalMinutes: number;
	heartbeatIntervalSeconds: number;
	idleTimeoutMinutes: number;
}

export const DEFAULT_SETTINGS: WakaTimeSettings = {
	enabled: true,
	excludePaths: ["Templates/", "Archive/"],
	retentionDays: 365,
	dailyGoalMinutes: 60,
	heartbeatIntervalSeconds: 30,
	idleTimeoutMinutes: 5,
};
