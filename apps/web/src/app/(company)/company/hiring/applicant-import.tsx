import { useState } from 'react';
import s from './hiring.module.css';

type Preview = {
  total: number;
  inserted: number;
  errorCount: number;
  errors: { row: number; field: string }[];
  sample: { name: string; position: string; screeningScore: number }[];
};
const fields: Record<string, string> = {
  name: '이름',
  email: '이메일',
  position: '지원 직무',
  applicationText:'지원서',
  screeningScore: '서류 평가 점수',
  duplicate: '파일 내 중복 이메일',
  existing: '이미 등록된 이메일',
};
export function ApplicantImport({
  url,
  done,
  busy,
  setBusy,
}: {
  url: string;
  done: (count: number) => void;
  busy: boolean;
  setBusy: (state: boolean) => void;
}) {
  const [file, select] = useState<File>();
  const [preview, setPreview] = useState<Preview>();
  const [error, fail] = useState('');
  async function upload(csv: File, dryRun: boolean) {
    fail('');
    setPreview(undefined);
    if (csv.size > 1048576 || !csv.size) {
      fail('1 MiB 이하의 비어 있지 않은 CSV를 선택하세요.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(url + '/imports?dryRun=' + dryRun, {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv', 'X-Sphinx-Request': 'hiring' },
        body: csv,
      });
      if (!response.ok) {
        fail(
          response.status === 409
            ? '공고 상태 또는 중복 등록을 확인하고 다시 선택하세요.'
            : response.status === 400
              ? 'CSV 열 이름과 UTF-8 인코딩을 확인하세요.'
              : '로그인 상태와 공고 담당자 권한을 확인하세요.',
        );
        return;
      }
      const report: Preview = await response.json();
      if (dryRun) setPreview(report);
      else done(report.inserted);
    } catch {
      fail('연결이 끊겼습니다. 등록 여부를 확인한 뒤 다시 시도하세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className={s.tools}>
        <a className={s.btn} href="/docs/applicants.csv" download>
          CSV 양식
        </a>
        <small>UTF-8 · 최대 5,000명 · 1 MiB</small>
      </div>
      <label>
        지원자 파일
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(e) => {
            const next = e.target.files?.[0];
            select(next);
            setPreview(undefined);
            fail('');
            if (next) void upload(next, true);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div aria-live="polite">
          <b>
            지원자 {preview.total.toLocaleString('ko-KR')}명 · 오류{' '}
            {preview.errorCount}건
          </b>
          {preview.errorCount > 0 ? (
            <>
              <p>
                오류를 수정한 뒤 파일을 다시 선택하세요. 첫 지원자가 1번입니다.
              </p>
              {preview.errors.map((e) => (
                <p key={e.row}>
                  {e.row}번 · {fields[e.field] ?? '열 확인'}
                </p>
              ))}
              {preview.errorCount > 50 && <p>처음 50건만 표시합니다.</p>}
            </>
          ) : (
            preview.sample.map((r, i) => (
              <p key={i}>
                {r.name} · {r.position} · {r.screeningScore}점
              </p>
            ))
          )}
        </div>
      )}
      <button
        className={s.primary}
        type="button"
        disabled={busy || !preview || !!preview.errorCount}
        onClick={() => {
          if (file && preview && !preview.errorCount) void upload(file, false);
        }}
      >
        {busy
          ? '처리 중'
          : preview && !preview.errorCount
            ? preview.total.toLocaleString('ko-KR') + '명 서류 전형에 등록'
            : '일괄 등록'}
      </button>
    </>
  );
}
