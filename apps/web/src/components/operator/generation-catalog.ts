import {
  generationPageSize,
  type GenerationCatalogQuery,
  type GenerationDashboard,
} from '@project-c/contracts';

export type CatalogFilter = Required<GenerationCatalogQuery>;

export const initialCatalog: CatalogFilter = {
  view: 'draft',
  q: '',
  assessment: 'all',
  page: 1,
};

// 예시 계정은 서버에 접근하지 않고 같은 탭과 검색 조건을 적용한다.
export function pageGenerationPreview(
  data: GenerationDashboard,
  filter: GenerationCatalogQuery,
): GenerationDashboard {
  const active = data.jobs.filter((job) => job.state !== 'SUPERSEDED');
  const published = active.filter((job) => job.state === 'PUBLISHED').length;
  const needle = filter.q.trim().toLowerCase();
  const visible = active.filter((job) => {
    if (filter.view === 'public' && job.state !== 'PUBLISHED') return false;
    if (filter.view === 'draft' && job.state === 'PUBLISHED') return false;
    if (
      filter.assessment !== 'all' &&
      (job.assessment ?? 'other') !== filter.assessment
    )
      return false;
    return job.title.toLowerCase().includes(needle);
  });
  const last = Math.max(1, Math.ceil(visible.length / generationPageSize));
  const page = Math.min(filter.page, last);
  const start = (page - 1) * generationPageSize;
  return {
    ...data,
    jobs: visible.slice(start, start + generationPageSize),
    catalog: {
      all: active.length,
      draft: active.length - published,
      public: published,
      total: visible.length,
      page,
      pageSize: generationPageSize,
    },
  };
}
