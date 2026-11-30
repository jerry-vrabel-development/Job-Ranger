import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The browser tests' data (e2e/seed.sql) must be dated relative to now. A fixed
// date ages a day at a time until it crosses a line the app draws (a job open
// 60 days is a likely ghost job; "closed in the last 30 days"), and then tests
// fail on a calendar date with no code change. That happened on 2026-11-30.

const SEED = readFileSync(join(import.meta.dirname, '../../e2e/seed.sql'), 'utf8');

/** Any date, quoted or inside other text, except the scoring prompt's version ('2026-11-26.1'), a label. */
const FIXED_DATE = /\d{4}-\d{2}-\d{2}(?!\.\d+')/g;

describe('the browser tests’ data', () => {
	it('has no fixed dates, only dates relative to now', () => {
		const lines = SEED.split('\n');
		const fixed = lines.flatMap((line, index) =>
			line.trimStart().startsWith('--')
				? []
				: [...line.matchAll(FIXED_DATE)].map((match) => `line ${String(index + 1)}: ${match[0]}`)
		);
		expect(fixed).toEqual([]);
	});

	it('is checked: the pattern finds a fixed date and lets a prompt version through', () => {
		expect("'2026-10-01T11:23:00.000Z'".match(FIXED_DATE)).toHaveLength(1);
		expect("'2026-11-20'".match(FIXED_DATE)).toHaveLength(1);
		expect(`'{"posted":"2026-10-01"}', 'Seen 2026-10-01 at noon'`.match(FIXED_DATE)).toHaveLength(
			2
		);
		expect("'2026-11-26.1'".match(FIXED_DATE)).toBeNull();
		expect(
			"strftime('%Y-%m-%dT', 'now', '-11 days') || '11:23:00.000Z'".match(FIXED_DATE)
		).toBeNull();
	});
});
