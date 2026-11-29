import { TIME_ZONE } from '#lib/jobs/display.ts';
import { dollars } from '#lib/money.ts';

/**
 * A daily run as the app reads it (design note 0011). Counts and our own
 * words only. Fields are null until the run gets that far.
 */
export interface RunRecord {
	readonly id: number;
	/** ISO times. */
	readonly scheduledAt: string;
	readonly startedAt: string;
	readonly finishedAt: string | null;
	readonly fetch: {
		readonly boards: number;
		readonly ok: number;
		readonly failed: number;
		readonly added: number;
		readonly closed: number;
		readonly deferred: number;
	} | null;
	readonly scoring: 'off' | 'ran' | 'failed' | null;
	/** Present when scoring ran. */
	readonly scoringCounts: {
		readonly scored: number;
		readonly unscored: number;
		readonly waiting: number;
		readonly spentMicros: number;
		readonly stopped: 'cap' | 'time' | 'error' | null;
	} | null;
	readonly problem: string | null;
}

const HOUR_MS = 60 * 60 * 1000;

/** No run started in this long means one was missed: a day, plus room for a late start. */
export const MISSED_AFTER_MS = 26 * HOUR_MS;

/** A run still unfinished this long after it started has stopped (they take minutes). */
export const UNFINISHED_AFTER_MS = 20 * 60 * 1000;

/** The daily run's time (cron/wrangler.jsonc: 23 11 * * *). */
const RUN_HOUR_UTC = 11;
const RUN_MINUTE_UTC = 23;

const WHEN = new Intl.DateTimeFormat('en-US', {
	month: 'short',
	day: 'numeric',
	hour: 'numeric',
	minute: '2-digit',
	timeZone: TIME_ZONE
});

/** "Nov 29, 5:23 AM", in my time zone. */
export function whenLabel(iso: string): string {
	return WHEN.format(new Date(iso));
}

/** When the next daily run is due, after `now`. */
export function nextRunAt(now: Date): Date {
	const next = new Date(now);
	next.setUTCHours(RUN_HOUR_UTC, RUN_MINUTE_UTC, 0, 0);
	if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
	return next;
}

/**
 * Whether the daily run is working, from its own records (newest first).
 * Anything but fine comes with words to show; `alarm` is false only for
 * "not yet", which is information, not a problem.
 */
export type RunHealth =
	| { readonly kind: 'fine' }
	| {
			readonly kind: 'not yet' | 'missed' | 'unfinished' | 'problem';
			readonly alarm: boolean;
			readonly words: string;
	  };

export function runHealth(runs: readonly RunRecord[], now: Date): RunHealth {
	const newest = runs[0];
	if (newest === undefined) {
		return {
			kind: 'not yet',
			alarm: false,
			words: `No daily check has run yet. The first is at ${whenLabel(nextRunAt(now).toISOString())}.`
		};
	}
	const age = now.getTime() - Date.parse(newest.startedAt);
	if (age > MISSED_AFTER_MS) {
		return {
			kind: 'missed',
			alarm: true,
			words: `The daily check hasn’t run since ${whenLabel(newest.startedAt)}, so jobs haven’t been checked since then.`
		};
	}
	if (newest.finishedAt === null) {
		// Still running, most likely: nothing to say yet.
		if (age <= UNFINISHED_AFTER_MS) return { kind: 'fine' };
		return {
			kind: 'unfinished',
			alarm: true,
			words: `The daily check on ${whenLabel(newest.startedAt)} started but didn’t finish.`
		};
	}
	if (newest.problem !== null) {
		return {
			kind: 'problem',
			alarm: true,
			words: `The daily check on ${whenLabel(newest.startedAt)} ran into a problem. ${newest.problem}`
		};
	}
	return { kind: 'fine' };
}

const STOPPED_WORDS = {
	cap: 'stopped at the day’s cap',
	time: 'stopped for time',
	error: 'stopped on an error'
} as const;

/** One run as a row of words for the Insights table. */
export interface RunRow {
	readonly id: number;
	readonly when: string;
	readonly boards: string;
	readonly jobs: string;
	readonly scoring: string;
	readonly outcome: string;
}

export function runRow(run: RunRecord, now: Date): RunRow {
	const fetch = run.fetch;
	const counts = run.scoringCounts;
	let scoring: string;
	if (counts !== null) {
		const parts = [
			`${String(counts.scored)} scored`,
			`${String(counts.unscored)} unscored`,
			dollars(counts.spentMicros)
		];
		if (counts.waiting > 0) parts.push(`${String(counts.waiting)} waiting`);
		scoring =
			parts.join(', ') + (counts.stopped === null ? '' : `; ${STOPPED_WORDS[counts.stopped]}`);
	} else if (run.scoring === 'off') scoring = 'Not set up';
	else if (run.scoring === 'failed') scoring = 'Stopped part way';
	else scoring = 'Not reached';
	let outcome: string;
	if (run.finishedAt !== null) outcome = run.problem ?? 'Finished';
	else if (now.getTime() - Date.parse(run.startedAt) <= UNFINISHED_AFTER_MS) outcome = 'Running';
	else outcome = 'Didn’t finish';
	return {
		id: run.id,
		when: whenLabel(run.startedAt),
		boards:
			fetch === null
				? 'Not reached'
				: `${String(fetch.ok)} of ${String(fetch.boards)}` +
					(fetch.deferred > 0 ? `, ${String(fetch.deferred)} left for tomorrow` : ''),
		jobs: fetch === null ? '' : `${String(fetch.added)} new, ${String(fetch.closed)} closed`,
		scoring,
		outcome
	};
}
