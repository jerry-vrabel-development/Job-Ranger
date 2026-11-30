import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { dayLabel, daysAgo } from './seeded.ts';

// Data comes from e2e/seed.sql: 45 open jobs (3 new; one each from Greenhouse and Lever), 1 closed, and one board
// that couldn't be read. These tests only read, so they can run in parallel.

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const LONG_TITLE = /^Principal Staff Senior Lead Software Development Engineer in Test/;

test.describe('the jobs page', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/jobs');
	});

	test('has one main heading, a clear title, and says how many jobs there are', async ({
		page
	}) => {
		await expect(page).toHaveTitle('Jobs · Job Ranger');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jobs');
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
		await expect(page.getByText('45 open jobs from 4 job boards, newest first.')).toBeVisible();
		await expect(page.getByText('3 new.')).toBeVisible();
	});

	test('lists every open job as its own heading, newest first, without closed ones', async ({
		page
	}) => {
		const headings = page.getByRole('list').first().getByRole('heading', { level: 2 });
		await expect(headings).toHaveCount(45);
		await expect(headings.nth(0)).toHaveText('Senior Software Engineer, AccessibilityNew');
		await expect(headings.nth(1)).toHaveText(LONG_TITLE);
		// Undated postings come last.
		await expect(headings.last()).toHaveText('QA EngineerNew');
		await expect(page.getByRole('heading', { name: 'Closed Role' })).toHaveCount(0);
	});

	test('gives every job its real apply link, named for the job', async ({ page }) => {
		const apply = page.getByRole('link', {
			name: 'Apply for Senior Software Engineer, Accessibility at Example Co',
			exact: true
		});
		await expect(apply).toHaveAttribute(
			'href',
			'https://jobs.ashbyhq.com/example/newest/application'
		);
		await expect(apply).toHaveText(
			'Apply for Senior Software Engineer, Accessibility at Example Co'
		);
		const posting = page.getByRole('link', {
			name: 'Read the posting for Senior Software Engineer, Accessibility at Example Co',
			exact: true
		});
		await expect(posting).toHaveText(
			'Read the posting for Senior Software Engineer, Accessibility at Example Co'
		);
		const all = page.getByRole('link', { name: /^Apply for / });
		await expect(all).toHaveCount(45);
		for (const href of await all.evaluateAll((links) =>
			links.map((link) => link.getAttribute('href') ?? '')
		)) {
			expect(href).toMatch(
				/^https:\/\/(jobs\.ashbyhq\.com\/example\/.+\/application|job-boards\.greenhouse\.io\/civic\/jobs\/\d+|jobs\.lever\.co\/flight\/[0-9a-f-]+\/apply)$/
			);
		}
	});

	test('says everything in words: new, pay, workplace and dates', async ({ page }) => {
		const first = page.getByRole('article').first();
		await expect(first.getByText('New', { exact: true })).toBeVisible();
		await expect(first.getByText('Chicago, IL; Remote (US) · Hybrid')).toBeVisible();
		await expect(first.getByText('$150K - $180K')).toBeVisible();
		await expect(first.locator('time')).toHaveAttribute(
			'datetime',
			daysAgo(12, '15:00:00.000Z').toISOString()
		);

		const undated = page.getByRole('article', { name: /QA Engineer/ });
		await expect(undated.getByText('Pay not posted')).toBeVisible();
		await expect(undated.getByText('Location not given · Workplace not stated')).toBeVisible();
		await expect(undated.getByText('Posting date not given')).toBeVisible();

		const greenhouseJob = page.getByRole('article', { name: /Benefits Access/ });
		await expect(greenhouseJob.getByText('See the posting for pay')).toBeVisible();
		await expect(greenhouseJob.getByText('Remote - US · Remote')).toBeVisible();

		const leverJob = page.getByRole('article', { name: /Flight Controls/ });
		await expect(leverJob.getByText('$150,000 – $190,000 per year')).toBeVisible();
		await expect(leverJob.getByText('Remote - US; Austin, TX · Remote')).toBeVisible();
		await expect(leverJob.getByText('Engineering · Avionics')).toBeVisible();
	});

	test('warns of a possible ghost job in words, with its facts', async ({ page }) => {
		const long = page.getByRole('article', { name: /^Principal Staff Senior Lead/ });
		await expect(
			long.getByText(
				new RegExp(
					`^Ghost-job warning: Open \\d+ days \\(since ${dayLabel(daysAgo(13, '15:00:00.000Z'))}, the board’s date\\), reposted twice\\. Long-open or reposted jobs are sometimes never filled\\. A warning, not a verdict\\.$`
				)
			)
		).toBeVisible();
		const fresh = page.getByRole('article', { name: 'Senior Software Engineer, Accessibility' });
		await expect(fresh.getByText(/Ghost-job warning/)).toHaveCount(0);
	});

	test('says when pay is missing where a state’s law requires it, and links the rule', async ({
		page
	}) => {
		const job = page.getByRole('article', { name: 'Software Engineer 3', exact: true });
		await expect(
			job.getByText(
				'Pay missing: No pay is posted. Illinois requires a pay range in job postings from employers with 15 or more employees: Illinois’s rule on the state’s own site. Whether it covers this job depends on the employer’s size and where the work is done. Information, not legal advice.'
			)
		).toBeVisible();
		await expect(
			job.getByRole('link', { name: 'Illinois’s rule on the state’s own site' })
		).toHaveAttribute(
			'href',
			'https://labor.illinois.gov/laws-rules/conmed/equal-pay-act-salary-transparency.html'
		);
		// Greenhouse's list never carries pay, so its jobs aren't judged.
		const greenhouse = page.getByRole('article', { name: 'Software Engineer, Benefits Access' });
		await expect(greenhouse.getByText(/Pay missing/)).toHaveCount(0);
		const paid = page.getByRole('article', { name: 'Software Engineer 2', exact: true });
		await expect(paid.getByText(/Pay missing/)).toHaveCount(0);
	});

	test('says when a board could not be read, and why', async ({ page }) => {
		await expect(page.getByText('1 board couldn’t be read in the last check.')).toBeVisible();
		await page.getByText('Job boards (4)').click();
		await expect(
			page.getByText(
				`could not be read on ${dayLabel(daysAgo(11, '11:23:00.000Z'))}. Board not found (404)`,
				{ exact: false }
			)
		).toBeVisible();
	});

	test('says when the daily check ran into a problem, in words, and where to look', async ({
		page
	}) => {
		// From e2e/seed.sql: the newest run, an hour ago, hit a refused key.
		const notice = page.getByText(/^Problem: The daily check on .+ ran into a problem\./);
		await expect(notice).toContainText('Scoring failed. The API key was refused (401).');
		await expect(notice).toContainText('Its log is under job-ranger-daily in Cloudflare');
		await expect(notice.getByRole('link', { name: 'Insights' })).toHaveAttribute(
			'href',
			'/insights'
		);
	});

	test('marks the page it is on in the main navigation', async ({ page }) => {
		const nav = page.getByRole('navigation', { name: 'Main' });
		await expect(nav.getByRole('link', { name: 'Jobs' })).toHaveAttribute('aria-current', 'page');
	});

	for (const colorScheme of ['light', 'dark'] as const) {
		test(`has no WCAG 2.2 AA violations (${colorScheme})`, async ({ page }) => {
			await page.emulateMedia({ colorScheme });
			await page.goto('/jobs');
			await page.getByText('Job boards (4)').click();
			const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
			expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
		});
	}

	test('reflows at 320 pixels wide, long titles and all', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto('/jobs');
		await expect(page.getByRole('heading', { name: LONG_TITLE })).toBeVisible();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(0);
	});

	test('reaches the first apply link by keyboard, with a visible focus', async ({
		page,
		browserName
	}) => {
		test.skip(browserName === 'webkit', 'WebKit does not tab to links by default');
		const apply = page.getByRole('link', { name: /^Apply for Senior Software Engineer/ });
		// Past the skip link, the header and the filter controls.
		for (let i = 0; i < 25 && !(await apply.evaluate((el) => el === document.activeElement)); i++) {
			await page.keyboard.press('Tab');
		}
		await expect(apply).toBeFocused();
		const outline = await apply.evaluate((el) => getComputedStyle(el).outlineStyle);
		expect(outline).toBe('solid');
	});

	test('breaks no rule of its own security policy', async ({ page }) => {
		const violations: string[] = [];
		page.on('console', (message) => {
			if (/Content Security Policy|Content-Security-Policy/i.test(message.text())) {
				violations.push(message.text());
			}
		});
		await page.goto('/jobs');
		await page.waitForLoadState('networkidle');
		expect(violations).toEqual([]);
	});
});

// From e2e/seed.sql: Benefits Access scored 5 and Flight Controls scored 2, both with an older
// profile; no other job is scored, and scoring is off (no API key).
test.describe('Jobs: fit scores', () => {
	test('shows a score in words, with its reasons and sources, and says it will be scored again', async ({
		page
	}) => {
		await page.goto('/jobs');
		const civic = page.getByRole('article', { name: /Benefits Access/ });
		await expect(civic.getByText('Fit: 5 · Strong fit.')).toBeVisible();
		await expect(
			civic.getByText('Civic tech work on accessible forms, which you know well.')
		).toBeVisible();
		await expect(
			civic.getByText(/scored before your facts, interests or preferences/i)
		).toBeVisible();
		const why = civic.getByText('Why it scored 5 · Strong fit');
		await why.click();
		const reasons = civic.locator('ul.reasons > li');
		await expect(reasons).toHaveCount(2);
		await expect(reasons.first()).toContainText('For: It is accessible forms in TypeScript.');
		await expect(reasons.first()).toContainText('Posting: “accessible forms in TypeScript”');
		const flight = page.getByRole('article', { name: /Flight Controls/ });
		await expect(flight.getByText('Fit: 2 · Weak fit.')).toBeVisible();
		await flight.getByText('Why it scored 2 · Weak fit').click();
		await expect(flight.locator('ul.reasons > li')).toContainText(
			'Against: It needs ten years of embedded work.'
		);
	});

	test('says why a job has no score, and offers no Score now while scoring is off', async ({
		page
	}) => {
		await page.goto('/jobs');
		const first = page.getByRole('article').first();
		await expect(
			first.getByText('Not scored: the board sent no posting text to read.')
		).toBeVisible();
		await expect(page.getByRole('button', { name: /^Score now/ })).toHaveCount(0);
	});

	test('orders by best fit when asked, keeping it in the address', async ({ page }) => {
		await page.goto('/jobs');
		await page.getByLabel('Order').selectOption('fit');
		await page.getByRole('button', { name: 'Show jobs' }).click();
		await expect(page).toHaveURL(/sort=fit/);
		await expect(page.getByRole('status').first()).toContainText('best fit first');
		const headings = page.getByRole('article').getByRole('heading', { level: 2 });
		await expect(headings.nth(0)).toHaveText('Software Engineer, Benefits Access');
		await expect(headings.nth(1)).toHaveText('Senior Firmware Engineer, Flight Controls');
		await expect(page.getByLabel('Order')).toHaveValue('fit');
	});
});
