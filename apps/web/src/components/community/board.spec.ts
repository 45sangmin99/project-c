import { expect, test } from 'vitest';
import { samplePosts } from '../../app/sample-posts';
import { COMPANIES } from './post';
import { ALL_POSTS, listPosts, type BoardFilter } from './board';

function ids(filter: Partial<BoardFilter> = {}) {
  return listPosts({
    posts: samplePosts,
    filter: { ...ALL_POSTS, ...filter },
    submittedProblemIds: ['1003', '1001'],
    viewerName: 'sora',
    saved: ['notice-3', '3', '2'],
  }).map((post) => post.id);
}

test('전체글 상단에만 최근 공지 두 건을 고정한다', () => {
  expect(ids().slice(0, 3)).toEqual(['notice-1', 'notice-2', '1']);
  expect(ids({ section: '공지사항' })).toHaveLength(5);
  expect(ids({ category: '질문' })).not.toContain('notice-1');
});

test('기업별 커뮤니티에서는 해당 기업의 글만 최신순으로 보인다', () => {
  expect(ids({ section: 'Krafton' })).toEqual(['1', '3', '7']);
  expect(ids({ section: 'MUSINSA' })).toEqual(['2', '8']);
  for (const section of COMPANIES) {
    const posts = ids({ section });
    expect(posts.length).toBeGreaterThan(0);
    expect(posts).not.toContain('notice-1');
  }
});

test('기업과 글 종류, 관련 문제를 동시에 적용한다', () => {
  expect(
    ids({ section: 'Krafton', category: '풀이 공유', problem: '1007' }),
  ).toEqual(['3']);
  expect(
    ids({ section: 'MUSINSA', category: '질문', problem: 'submitted' }),
  ).toEqual(['8']);
  expect(ids({ section: 'MUSINSA', problem: '1007' })).toEqual([]);
});

test('글 종류와 제출한 문제 필터를 함께 적용한다', () => {
  expect(ids({ problem: 'submitted', category: '풀이 공유' })).toEqual([
    '5',
    '9',
  ]);
  expect(ids({ problem: '1007', category: '질문' })).toEqual(['1']);
  expect(ids({ problem: '1004', category: '질문' })).toEqual([]);
});

test('내 글과 스크랩을 분리하고 스크랩한 공지도 찾는다', () => {
  expect(ids({ section: '내가 쓴 글' })).toEqual(['5']);
  expect(ids({ section: '스크랩한 글' })).toEqual(['notice-3', '2', '3']);
  expect(ids({ section: '스크랩한 글', problem: '1007' })).toEqual(['3']);
});
