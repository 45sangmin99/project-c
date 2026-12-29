import { completeSample } from './remaining-reviews';
import { reviewSample } from './sample-review';
import type { HiringData } from '@project-c/contracts';
import { sampleScreening } from '../../../../../scripts/hiring/screening';
import { grade } from './screening-rubric';

const job = '80ba1093-06a3-4e51-8319-208e1ddebe6f';
// UUIDs were randomized during import. Match the original fixture only, never score an uploaded application.
function fixtures() {
  const { generated, profiles } = sampleScreening(job);
  const index = new Map<string, { total: number; slot: number } | null>();
  let next = 0;
  for (const p of generated) {
    if (p.jobId !== job) continue;
    const a = profiles.get(p.id)!;
    const key = JSON.stringify([p.name, a.role, a.total]);
    index.set(
      key,
      index.has(key)
        ? null
        : {
            total: grade(a.levels, a.result).total,
            slot: p.stage === 'AI 평가' ? next++ : -1,
          },
    );
  }
  return index;
}
let samples: ReturnType<typeof fixtures> | undefined;
export function previewScores(data: HiringData) {
  if (!data.people.some((p) => p.jobId === job && p.hasProfile)) return data;
  const index = (samples ??= fixtures());
  const ids = new Map<string, number>();
  const people = data.people.map((p) => {
    if (p.jobId !== job || !p.hasProfile || p.email) return p;
    const total = index.get(
      JSON.stringify([p.name, p.position, p.screeningScore]),
    );
    if (total == null) return p;
    ids.set(p.id, total.slot);
    return { ...p, screeningScore: total.total, previewRubric: true };
  });

  const entries = data.entries.map((e) => {
    const slot = ids.get(e.personId);
    if (slot !== undefined && slot >= 0 && e.report) {
      const reviewed = completeSample(slot, e.report);
      if (
        reviewed &&
        reviewed.evidence.prompt === e.report.evidence.prompt &&
        reviewed.evidence.proof === e.report.evidence.proof
      )
        return { ...e, report: reviewed };
    }
    const r = e.report;
    return r && ids.has(e.personId) ? { ...e, report: reviewSample(r) } : e;
  });
  return { ...data, people, entries };
}
