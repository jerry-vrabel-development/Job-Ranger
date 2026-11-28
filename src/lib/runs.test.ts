import { describe, expect, it } from 'vitest';
import {
	MISSED_AFTER_MS,
	nextRunAt,
	runHealth,
	runRow,
	UNFINISHED_AFTER_MS,
	whenLabel,
	type RunRecord
} from './runs.ts';

const STARTED = '2026-11-29T11:23:02.000Z';
const HOUR = 60 * 60 * 1000;
const after = (ms: number) => new Date(Date.parse(STARTED) + ms);

const FETCH = { boards: 17, ok: 16, failed: 1, added: 4, closed: 2, deferred: 0 };

const run = (fields: Partial<RunRecord> = {}): RunRecord => ({
	id: 1,
	scheduledAt: '2026-11-29T11:23:00.000Z',
	startedAt: STARTED,
	finishedAt: '2026-11-29T11:31:40.000Z',
	fetch: FETCH,
	scoring: 'off',
	scoringCounts: null,
	problem: null,
	...fields
});

describe('whenLabel and nextRunAt', () => {
	it('shows times in Chicago time', () => {
		expect(whenLabel(STARTED)).toBe('Nov 29, 5:23 AM');
		expect(whenLabel('2026-07-01T11:23:00.000Z')).toBe('Jul 1, 6:23 AM');
	});

	it('finds the next 11:23 UTC: later today, or tomorrow once it has passed', () => {
		expect(nextRunAt(new Date('2026-11-29T09:00:00.000Z')).toISOString()).toBe(
			'2026-11-29T11:23:00.000Z'
		);
		expect(nextRunAt(new Date('2026-11-29T11:23:00.000Z')).toISOString()).toBe(
			'2026-11-30T11:23:00.000Z'
		);
		expect(nextRunAt(new Date('2026-11-30T23:00:00.000Z')).toISOString()).toBe(
			'2026-12-01T11:23:00.000Z'
		);
	});
});

describe('runHealth', () => {
	it('says when the first run will be, as information, when there are none', () => {
		expect(runHealth([], new Date('2026-11-28T18:00:00.000Z'))).toEqual({
			kind: 'not yet',
			alarm: false,
			words: 'No daily check has run yet. The first is at Nov 29, 5:23 AM.'
		});
	});

	it('is fine after a clean run, up to 26 hours later', () => {
		expect(runHealth([run()], after(MISSED_AFTER_MS))).toEqual({ kind: 'fine' });
	});

	it('says a run was missed once 26 hours pass with no new one', () => {
		expect(runHealth([run()], after(MISSED_AFTER_MS + 1))).toEqual({
			kind: 'missed',
			alarm: true,
			words:
				'The daily check hasn’t run since Nov 29, 5:23 AM, so jobs haven’t been checked since then.'
		});
	});

	it('says nothing while a run is under way, then that it didn’t finish', () => {
		const running = run({ finishedAt: null });
		expect(runHealth([running], after(UNFINISHED_AFTER_MS))).toEqual({ kind: 'fine' });
		expect(runHealth([running], after(UNFINISHED_AFTER_MS + 1))).toEqual({
			kind: 'unfinished',
			alarm: true,
			words: 'The daily check on Nov 29, 5:23 AM started but didn’t finish.'
		});
	});

	it('gives the problem in its own words', () => {
		const failed = run({ problem: 'Scoring failed. The API key was refused (401).' });
		expect(runHealth([failed], after(HOUR))).toEqual({
			kind: 'problem',
			alarm: true,
			words:
				'The daily check on Nov 29, 5:23 AM ran into a problem. Scoring failed. The API key was refused (401).'
		});
	});

	it('goes by the newest run only: a newer clean run clears an older problem', () => {
		const older = run({ id: 1, startedAt: '2026-11-28T11:23:02.000Z', problem: 'It broke.' });
		expect(runHealth([run({ id: 2 }), older], after(HOUR))).toEqual({ kind: 'fine' });
	});
});

describe('runRow', () => {
	it('words a clean run with scoring off', () => {
		expect(runRow(run(), after(HOUR))).toEqual({
			id: 1,
			when: 'Nov 29, 5:23 AM',
			boards: '16 of 17',
			jobs: '4 new, 2 closed',
			scoring: 'Not set up',
			outcome: 'Finished'
		});
	});

	it('words scoring that ran, what it spent, what waits, and why it stopped', () => {
		const counts = { scored: 3, unscored: 1, waiting: 0, spentMicros: 1800, stopped: null };
		expect(runRow(run({ scoring: 'ran', scoringCounts: counts }), after(HOUR)).scoring).toBe(
			'3 scored, 1 unscored, $0.00'
		);
		const capped = { ...counts, waiting: 5, spentMicros: 100_000, stopped: 'cap' as const };
		expect(runRow(run({ scoring: 'ran', scoringCounts: capped }), after(HOUR)).scoring).toBe(
			'3 scored, 1 unscored, $0.10, 5 waiting; stopped at the day’s cap'
		);
	});

	it('words boards left for tomorrow, and a fetch that never finished', () => {
		expect(runRow(run({ fetch: { ...FETCH, deferred: 3 } }), after(HOUR)).boards).toBe(
			'16 of 17, 3 left for tomorrow'
		);
		expect(runRow(run({ fetch: null, scoring: null }), after(HOUR))).toMatchObject({
			boards: 'Not reached',
			jobs: '',
			scoring: 'Not reached'
		});
		expect(runRow(run({ scoring: 'failed' }), after(HOUR)).scoring).toBe('Stopped part way');
	});

	it('gives the outcome: the problem, still running, or didn’t finish', () => {
		expect(runRow(run({ problem: 'It broke.' }), after(HOUR)).outcome).toBe('It broke.');
		const open = run({ finishedAt: null });
		expect(runRow(open, after(UNFINISHED_AFTER_MS)).outcome).toBe('Running');
		expect(runRow(open, after(UNFINISHED_AFTER_MS + 1)).outcome).toBe('Didn’t finish');
	});
});
