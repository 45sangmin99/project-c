import { describe, expect, it } from 'vitest';
import type { Surface } from './home-schema';
import { appData } from './surface-data';

const app: Surface = {
  today: '2027-12-30',
  program: 'function render() { return ""; }',
  jobs: [
    {
      id: 'toss-scheduling',
      company: '스러운스튜디오',
      problemId: 'toss-scheduling',
      start: '2027-12-31',
      deadline: '2028-01-02',
    },
    { id: 'first', start: '2028-01-01', deadline: '2028-01-01' },
    { id: 'closing', deadline: '2028-01-01' },
    { id: 'opening', start: '2028-01-01' },
    { id: 'undated' },
  ],
  problems: [
    { id: 'paused', problemId: 'paused', state: 'paused' },
    {
      id: 'toss-scheduling',
      problemId: 'toss-scheduling',
      client: '토스',
      state: 'completed',
      submitted: '2028-01-01',
    },
    {
      id: 'second',
      problemId: 'second',
      state: 'submitted',
      submitted: '2028-01-01',
    },
    { id: 'new', problemId: 'new', state: 'new' },
  ],
};

describe('appData', () => {
  it('keeps the hiring company separate from the problem client and joins only by problemId', () => {
    const { jobs, problems } = appData(app, {});
    expect(jobs[0].company).toBe('스러운스튜디오');
    expect(jobs[0].problem).toEqual(problems[1]);
    expect(jobs[0].problem?.client).toBe('토스');
    expect(jobs[1].problem).toBeUndefined();
  });

  it('keeps all active jobs and submissions together and separates starts and deadlines', () => {
    const { selected, days, attempts } = appData(app, {
      month: '2028-01',
      date: '2028-01-01',
    });
    expect(selected).toBe(days[0]);
    expect(selected.starts.map((j) => j.id)).toEqual(['first', 'opening']);
    expect(selected.deadlines.map((j) => j.id)).toEqual(['first', 'closing']);
    expect(selected.jobs.map((j) => j.id)).toEqual([
      'toss-scheduling',
      'first',
      'closing',
      'opening',
    ]);
    expect(selected.attempts.map((p) => p.id)).toEqual([
      'toss-scheduling',
      'second',
    ]);
    expect(attempts.map((p) => p.id)).toEqual([
      'paused',
      'toss-scheduling',
      'second',
    ]);
    expect(days.slice(1).flatMap((d) => d.attempts)).toHaveLength(0);
    expect(days[1].jobs).toEqual(days[1].deadlines);
    expect(days[1].jobs.map((j) => j.id)).toEqual(['toss-scheduling']);
    expect(days[2].jobs).toHaveLength(0);
  });

  it('represents missing dates with filterable empty strings', () => {
    const { jobs, problems, attempts } = appData(app, {});
    expect(jobs[4]).toMatchObject({ start: '', deadline: '' });
    expect(problems[3].submitted).toBe('');
    expect(attempts[0].submitted).toBe('');
    expect(jobs.filter((j) => j.start.startsWith('2027-'))).toHaveLength(1);
    expect(jobs.filter((j) => j.deadline.startsWith('2028-'))).toHaveLength(3);
    expect(
      problems.filter((p) => p.submitted.startsWith('2028-')),
    ).toHaveLength(2);
  });

  it('moves across years, ignoring a stale selection and retaining only the correct dates', () => {
    const dec = appData(app, { month: '2027-13' });
    expect(dec.selected.date).toBe(app.today);
    expect(dec.next).toBe('2028-01');
    expect(dec.days[30].starts.map((j) => j.id)).toEqual(['toss-scheduling']);
    expect(dec.days.flatMap((d) => d.attempts)).toHaveLength(0);
    const jan = appData(app, { month: dec.next, date: app.today });
    expect(jan.prev).toBe('2027-12');
    expect(jan.selected.date).toBe('2028-01-01');
    expect(jan.days[0].weekday).toBe(6);
    expect(jan.days[30].date).toBe('2028-01-31');
    expect(
      appData(app, { month: jan.month, date: '2028-01-31' }).selected.day,
    ).toBe(31);
  });

  it.each([
    ['2028-02', 29],
    ['2027-02', 28],
    ['2028-04', 30],
    ['2028-05', 31],
  ] as const)('includes both endpoints of %s', (month, last) => {
    const { days, selected } = appData(app, { month });
    expect(days).toHaveLength(last);
    expect(selected.date).toBe(month + '-01');
    expect(days[last - 1].date).toBe(month + '-' + last);
  });

  it('excludes private fields from jobs, linked problems, attempts, and calendar data', () => {
    const privateFields = {
      answer: 'PRIVATE',
      userId: 'PRIVATE',
      token: 'PRIVATE',
      jobUrl: 'https://example.org/PRIVATE',
    };
    const surface = {
      ...app,
      jobs: app.jobs.map((j) => ({ ...j, ...privateFields })),
      problems: app.problems.map((p) => ({ ...p, ...privateFields })),
    };
    const data = appData(surface, { month: '2028-01', ...privateFields });
    expect(JSON.stringify(data)).not.toContain('PRIVATE');
  });
});
