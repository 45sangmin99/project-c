import { useEffect, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Search,
  ChevronRight,
  PackageOpen,
} from 'lucide-react';
import { z } from 'zod';
import { CHANGE_FILE, INITIAL_FILES } from './scenario';
import styles from './workspace.module.css';

const tableSchema = z.array(z.array(z.string())).min(1);
const base = '/commerce-ops/';
export const INITIAL_ZIP = base + 'initial.zip';

export function DownloadFile({ name }: { name: string }) {
  return (
    <a href={base + name} download={name} className={styles.link}>
      <Download size={16} />
      {name}
    </a>
  );
}

export function Brief({
  openFile,
  updated,
}: {
  openFile: (file: string) => void;
  updated: boolean;
}) {
  const files = updated ? [CHANGE_FILE, ...INITIAL_FILES] : INITIAL_FILES;
  return (
    <article className={styles.brief}>
      <span className={styles.kicker}>
        커머스 운영팀　 /　 2026. 11. 20. 금요일
      </span>
      <h2>오늘 출고할 코트가 다 오지 않았어요</h2>
      <p>
        자체 제작 코트를 예약 판매한 쇼핑몰입니다. 오늘 출고를 약속했는데 아침에
        공장에서 이런 연락이 왔습니다.
      </p>
      <blockquote>
        “오늘 납품하기로 한 1,200벌 중 700벌만 먼저 보냈습니다. 나머지는 다음
        주에 보내려고 하는데 아직 날짜가 안 나왔어요.”
      </blockquote>
      <p>
        오후 1시, 물류센터에서 검수를 마쳤습니다. 오늘 출고할 상품은{' '}
        <strong>오후 3시까지</strong> 센터에 알려야 합니다.
      </p>
      <h3>박지현 매니저의 요청</h3>
      <p>
        “입고 일정이 바뀔 때마다 엑셀을 내려받아서 주문을 하나씩 확인해요.
        지난번에는 상품을 이미 받은 분께도 지연 문자가 나갔어요. 저희가 배송
        지연에 대응할 때 쓸 웹앱을 만들어 주세요.”
      </p>
      <p>
        매니저와 대화해 어떤 업무를 먼저 해결할지 정하세요. 자료를 내려받고
        원하는 AI 도구와 함께 구현한 웹앱을 ‘내 작업물’에 담으세요. 실제
        발송이나 전송은 하지 않습니다.
      </p>
      <div className={styles.row}>
        <h3>제공 자료 {files.length}개</h3>
        <a
          href={INITIAL_ZIP}
          download="1025_초기자료.zip"
          className={styles.link}
        >
          <PackageOpen size={17} />
          초기 자료 ZIP
        </a>
      </div>
      <div className={styles.files}>
        {files.map((file) => (
          <button key={file} onClick={() => openFile(file)}>
            {file.endsWith('.md') ? (
              <FileText size={18} />
            ) : (
              <FileSpreadsheet size={18} />
            )}
            {file}
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
    </article>
  );
}

type ViewerProps = {
  name: string;
  updated: boolean;
  onSelect: (file: string) => void;
};
export function Viewer({ name, updated, onSelect }: ViewerProps) {
  const [rows, setRows] = useState<string[][]>([]);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(100);
  const [attempt, setAttempt] = useState(0);
  const isLate = name === CHANGE_FILE;
  const files = updated ? [CHANGE_FILE, ...INITIAL_FILES] : INITIAL_FILES;
  useEffect(() => {
    if (isLate && !updated) {
      return;
    }
    const controller = new AbortController();
    async function load() {
      const result = await fetch(
        base + (isLate ? 'changes.json' : 'records.json'),
        { signal: controller.signal },
      );
      if (!result.ok) {
        throw new Error('자료 조회 실패');
      }
      const data: unknown = await result.json();
      const raw = isLate
        ? data
        : z.record(z.string(), z.unknown()).parse(data)[name];
      if (!controller.signal.aborted) {
        setRows(tableSchema.parse(raw));
      }
    }
    load().catch(() => {
      if (!controller.signal.aborted) {
        setError(true);
      }
    });
    return () => controller.abort();
  }, [isLate, name, attempt, updated]);
  const [head, ...body] = rows;
  const filtered = body.filter((row) =>
    row.some((field) =>
      field.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  return (
    <section className={styles.viewer}>
      <div className={styles.row}>
        <select
          aria-label="자료 선택"
          value={name}
          onChange={(e) => onSelect(e.target.value)}
        >
          {files.map((file) => (
            <option key={file}>{file}</option>
          ))}
        </select>
        <a href={base + name} download className={styles.link}>
          <Download size={16} />
          원본 받기
        </a>
      </div>
      {error ? (
        <button
          onClick={() => {
            setError(false);
            setAttempt(attempt + 1);
          }}
        >
          파일을 열 수 없습니다. 다시 시도
        </button>
      ) : !head ? (
        <p role="status">자료를 여는 중…</p>
      ) : name.endsWith('.md') ? (
        <p className={styles.copy}>{head[0]}</p>
      ) : (
        <>
          <div className={styles.row}>
            <label className={styles.search}>
              <Search size={16} />
              <input
                type="search"
                placeholder="주문번호 또는 내용 검색"
                aria-label="자료 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(100);
                }}
              />
            </label>
            <small aria-live="polite">
              {filtered.length.toLocaleString('ko-KR')} /{' '}
              {body.length.toLocaleString('ko-KR')}행
            </small>
          </div>
          <div className={styles.scroll} tabIndex={0}>
            <table aria-label={name}>
              <thead>
                <tr>
                  {head.map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, limit).map((row, i) => (
                  <tr key={i}>
                    {row.map((value, index) => (
                      <td
                        key={head[index]}
                        className={
                          value.length > 22 ? styles.longText : undefined
                        }
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && (
              <p>
                {body.length
                  ? '일치하는 행이 없습니다.'
                  : '물류센터에서 사용하는 빈 양식입니다.'}
              </p>
            )}
            {filtered.length > limit && (
              <button
                className={styles.secondary}
                onClick={() => setLimit(limit + 100)}
              >
                다음 100행 보기
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
