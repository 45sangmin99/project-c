import { useState, type FormEvent } from 'react';
import { Button, ButtonLink } from '../ui/button';
import { Field, Select, TextArea, TextInput } from '../ui/fields';
import { ActionRow } from '../ui/layout';
import { Tabs } from '../ui/tabs';
import { findCompany } from './board';
import {
  COMPANIES,
  type Company,
  type PostCategory,
  type PostDetails,
} from './post';

const CATEGORIES = [
  { value: '질문', label: '질문' },
  { value: '풀이 공유', label: '풀이 공유' },
] as const;

interface PostEditorProps {
  readonly initialCompany: Company | undefined;
  readonly viewerName: string;
  readonly id: string;
  readonly problems: readonly { readonly id: string; readonly title: string }[];
  readonly onPublish: (post: PostDetails) => void;
}

/** 글과 답글은 현재 데모에서만 유지한다. 서버에는 보내지 않는다. */
export function PostEditor({
  initialCompany,
  viewerName,
  id,
  problems,
  onPublish,
}: PostEditorProps) {
  const [category, setCategory] = useState<PostCategory>('질문');
  const [company, setCompany] = useState(initialCompany);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [problemId, setProblemId] = useState('');
  const isReady = Boolean(title.trim() && body.trim());

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!isReady) {
      return;
    }
    const problem = problems.find((option) => option.id === problemId);
    onPublish({
      id,
      company,
      category,
      title: title.trim(),
      author: viewerName,
      postedAt: '방금 전',
      likeCount: 0,
      replyCount: 0,
      replies: [],
      paragraphs: body.trim().split(/\n+/),
      preview: body.trim().slice(0, 90),
      problem: problem ? { id: problem.id, title: problem.title } : null,
    });
  }

  return (
    <form onSubmit={submit} className="mx-auto grid max-w-[700px] gap-5">
      <h2 className="title-page">글쓰기</h2>
      <Tabs
        label="작성할 글 종류"
        variant="chips"
        options={CATEGORIES}
        value={category}
        onChange={setCategory}
      />
      <Field label="기업별 커뮤니티">
        <Select
          value={company ?? ''}
          onChange={(event) => setCompany(findCompany(event.target.value))}
        >
          <option value="">기업 선택 안 함</option>
          {COMPANIES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="관련 문제">
        <Select
          value={problemId}
          onChange={(event) => setProblemId(event.target.value)}
        >
          <option value="">문제 선택 안 함</option>
          {problems.map((option) => (
            <option key={option.id} value={option.id}>
              {option.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="제목">
        <TextInput
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="어떤 이야기를 나누고 싶나요?"
          maxLength={100}
          required
        />
      </Field>
      <Field label="내용">
        <TextArea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={8}
          maxLength={4000}
          required
          placeholder={
            category === '질문'
              ? '막힌 부분과 이미 시도해 본 방법을 적어 주세요.'
              : '어떤 조건을 확인하고 어떻게 풀었는지 적어 주세요.'
          }
        />
      </Field>
      <div>
        <p className="text-cell text-muted">
          데모에서 쓴 글은 나에게만 보이며, 커뮤니티를 떠나거나 새로고침하면
          사라져요.
        </p>
        <ActionRow>
          <ButtonLink href="/community">취소</ButtonLink>
          <Button type="submit" variant="primary" disabled={!isReady}>
            글 등록
          </Button>
        </ActionRow>
      </div>
    </form>
  );
}
