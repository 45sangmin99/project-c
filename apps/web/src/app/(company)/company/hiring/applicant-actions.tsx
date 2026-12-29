import type { HiringData } from '@project-c/contracts';
import s from './hiring.module.css';

type Person = HiringData['people'][number];
export type SelectionAction = {
  initial?: string;
  title: '평가 메모 추가' | '연락하기' | '일정 만들기' | '불합격 처리';
  people: Person[];
};

export function downloadSelection(
  people: Person[],
  scores: Map<string, number>,
) {
  const rows = [
    ['지원자 ID', '이름', '전형', '서류 점수'],
    ...people.map((p) => [
      p.id,
      p.name,
      p.stage,
      String(scores.get(p.id) ?? ''),
    ]),
  ];
  const csv = rows
    .map((row) =>
      row
        .map(
          (field) =>
            '"' +
            field.replace(/^\s*[=+@-]/, "'$&").replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }),
  );
  link.download = '지원자-' + people.length + '명.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function ActionForm({
  action,
  save,
}: {
  action: SelectionAction;
  save: (note: string) => void;
}) {
  const { title, people } = action;
  const mail = title === '연락하기',
    meeting = title === '일정 만들기',
    reject = title === '불합격 처리';
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const content = String(fields.get('content') ?? '').trim();
        if (!content && !reject) return;
        const label = mail
          ? '연락 초안'
          : meeting
            ? '일정'
            : reject
              ? '불합격 사유'
              : '평가 메모';
        save(
          '[' +
            label +
            '] ' +
            [
              fields.get('subject'),
              String(fields.get('when') ?? '').replace('T', ' '),
              content,
            ]
              .filter(Boolean)
              .join('\n'),
        );
      }}
    >
      <div>
        <b>{people.length.toLocaleString('ko-KR')}명</b>　
        {people
          .slice(0, 3)
          .map((p) => p.name)
          .join(', ')}
        {people.length > 3
          ? ' 외 ' + (people.length - 3).toLocaleString('ko-KR') + '명'
          : ''}
      </div>
      {meeting && (
        <label>
          시작 시간
          <input name="when" type="datetime-local" required />
        </label>
      )}
      {mail && (
        <label>
          제목
          <input name="subject" required maxLength={100} />
        </label>
      )}
      <label>
        {reject
          ? '사유 (선택)'
          : meeting
            ? '일정명 및 장소'
            : mail
              ? '메일 내용'
              : '메모'}
        <textarea
          defaultValue={action.initial?.slice(0, 1000)}
          name="content"
          rows={4}
          required={!reject}
          maxLength={1000}
        />
      </label>
      <small>
        {reject
          ? '불합격 안내는 발송되지 않습니다.'
          : mail || meeting
            ? '지원자 메모에 저장됩니다. 메일이나 캘린더 초대는 발송되지 않습니다.'
            : '지원자별 기존 메모에 추가됩니다.'}
      </small>
      <button className={s.primary}>
        {reject
          ? '불합격 처리'
          : mail
            ? '초안 저장'
            : meeting
              ? '일정 메모 저장'
              : '메모 추가'}
      </button>
    </form>
  );
}
