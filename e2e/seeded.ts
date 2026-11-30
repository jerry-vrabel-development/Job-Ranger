/**
 * e2e/seed.sql dates everything relative to when it's loaded, as
 * `strftime('%Y-%m-%dT', 'now', '-N days') || 'HH:MM:SS.sssZ'`: N days back,
 * at a fixed time of day. So the test data never ages (a job first seen 58
 * days ago stays 58 days old, under the 60-day ghost-job line). This mirrors
 * that for tests that check a date the page shows.
 *
 * The seed reads "now" when the test server starts; this reads it when the
 * test runs. If a run crosses midnight UTC (6 pm Chicago in winter, 7 pm in
 * summer) in between, a date check is a day off and fails once. Running
 * again fixes it. Accepted (2026-11-30) as rarer and plainer than the fix.
 */
const DAY_MS = 86_400_000;

/** N days before today (UTC), at this time of day: the seed's form. */
export function daysAgo(days: number, time: string): Date {
	const today = new Date().toISOString().slice(0, 10);
	return new Date(Date.parse(`${today}T${time}`) - days * DAY_MS);
}

const DAY = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
	year: 'numeric',
	timeZone: 'America/Chicago'
});

/** "Nov 20, 2026": the app's day label, in my time zone. */
export function dayLabel(date: Date): string {
	return DAY.format(date);
}
