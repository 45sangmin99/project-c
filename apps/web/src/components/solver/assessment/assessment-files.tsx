'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Maximize,
  MessageSquarePlus,
  Minus,
  Paperclip,
  Plus,
  X,
} from 'lucide-react';
import { unzipSync } from 'fflate';
import { AssessmentResizer } from './assessment-resizer';
import styles from './assessment-files.module.css';

export type AssessmentFile = { path: string; body: string };

interface AssessmentFilesProps {
  files: readonly AssessmentFile[];
  attached?: readonly string[];
  onAttach?: (path: string) => void;
  onView?: (slot: number) => void;
}

const utf8 = new TextDecoder('utf-8', { fatal: true });
const korean = new TextDecoder('utf-16be', { fatal: true });

// 출제기의 단일 페이지 PDF에서 실제 도형과 글자만 읽는다. 외부 뷰어나 스크립트를 실행하지 않는다.
function renderBrief(bytes: Uint8Array) {
  const source = utf8.decode(bytes);
  const stream = source.split('\nstream\n')[1]?.split('\nendstream')[0];
  if (!stream || !source.includes('/MediaBox [0 0 595 842]')) {
    return null;
  }
  const parts: ReactNode[] = [];
  let fill = '#26342c';
  for (const line of stream.split('\n')) {
    const color = /^([\d.]+) ([\d.]+) ([\d.]+) rg$/.exec(line);
    if (color) {
      fill =
        'rgb(' +
        color
          .slice(1)
          .map((channel) => Math.round(Number(channel) * 255))
          .join(',') +
        ')';
      continue;
    }
    const box = /^(\d+) (\d+) (\d+) (\d+) re f$/.exec(line);
    if (box) {
      parts.push(
        <rect
          key={parts.length}
          x={box[1]}
          y={842 - Number(box[2]) - Number(box[4])}
          width={box[3]}
          height={box[4]}
          fill={fill}
        />,
      );
      continue;
    }
    const text =
      /^BT \/F([12]) ([\d.]+) Tf (\d+) (\d+) Td <([a-f\d]+)> Tj ET$/.exec(line);
    if (!text) {
      return null;
    }
    const hex = text[5].match(/../g) ?? [];
    const value = (text[1] === '1' ? korean : utf8).decode(
      Uint8Array.from(hex, (b) => parseInt(b, 16)),
    );
    parts.push(
      <text
        key={parts.length}
        x={text[3]}
        y={842 - Number(text[4])}
        fontSize={text[2]}
        fontWeight={Number(text[2]) > 13 || text[1] === '2' ? 700 : 400}
        fill={fill}
      >
        {value}
      </text>,
    );
  }
  return (
    <svg
      viewBox="0 0 595 842"
      className={styles.page}
      aria-label="업무 판단 기준"
    >
      {parts}
    </svg>
  );
}

// RASTRA가 생성하는 원장은 비압축 단일 시트이며 숫자와 짧은 영문 셀만 담는다.
function renderLedger(bytes: Uint8Array) {
  const name = 'xl/worksheets/sheet1.xml';
  const sheet = unzipSync(bytes, {
    filter: (entry) =>
      entry.name === name &&
      entry.compression === 0 &&
      entry.originalSize <= 65536,
  })[name];
  if (!sheet) {
    return null;
  }
  const rows = Array.from(
    utf8.decode(sheet).matchAll(/<row [^>]*>(.*?)<\/row>/g),
    (row) =>
      Array.from(
        row[1].matchAll(/<(t|v)>([A-Z\d]+)<\/\1>/g),
        (cell) => cell[2],
      ),
  );
  if (
    rows[0]?.join() !== 'ID,PERIOD,COUNT' ||
    rows.some((row) => row.length !== 3)
  ) {
    return null;
  }
  return (
    <table className={styles.ledger} aria-label="항목별 원장">
      <thead>
        <tr>
          <th scope="col">#</th>
          {rows[0].map((name) => (
            <th scope="col" key={name}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.slice(1).map((row, i) => (
          <tr key={i}>
            <th scope="row">{i + 2}</th>
            {row.map((value, j) => (
              <td key={j}>{value}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function renderFile({ path, body }: AssessmentFile) {
  if (!body || body.length > 2_000_000) {
    return null;
  }
  try {
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    switch (path.split('.').pop()?.toLowerCase()) {
      case 'pdf':
        return renderBrief(bytes);
      case 'xlsx':
        return renderLedger(bytes);
      case 'txt':
        return <pre className={styles.log}>{utf8.decode(bytes)}</pre>;
      case 'png':
        return body.startsWith('iVBORw0KGgo') ? (
          <img
            className={styles.page}
            alt={path + ' 항목별 이전 건수와 이번 건수 비교표'}
            src={'data:image/png;base64,' + body}
          />
        ) : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

function fileIcon(path: string) {
  if (path.endsWith('.xlsx')) {
    return FileSpreadsheet;
  }
  if (path.endsWith('.png')) {
    return FileImage;
  }
  return FileText;
}

export function AssessmentFiles({
  files,
  attached = [],
  onAttach,
  onView,
}: AssessmentFilesProps) {
  const [selected, setSelected] = useState('');
  const [zoom, setZoom] = useState(100);
  const [expanded, setExpanded] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const file = files.find(({ path }) => path === selected) ?? files[0];
  const content = useMemo(() => file && renderFile(file), [file]);
  if (!file) {
    return null;
  }
  const groups = new Map<string, AssessmentFile[]>();
  for (const entry of files) {
    const folder = entry.path.slice(0, entry.path.lastIndexOf('/') + 1);
    const group = groups.get(folder) ?? [];
    group.push(entry);
    groups.set(folder, group);
  }
  function attach(path: string) {
    if (dialogRef.current?.open) dialogRef.current.close();
    onAttach?.(path);
  }

  function list(entries: AssessmentFile[]) {
    return entries.map(({ path }) => {
      const Icon = fileIcon(path);
      const added = attached.includes(path);
      const label = added ? '채팅에 추가됨' : '채팅에 추가';
      return (
        <div className={styles.fileRow} key={path}>
          <button
            type="button"
            className={styles.fileName}
            title={path}
            aria-pressed={path === file.path}
            onClick={() => {
              onView?.(files.findIndex((f) => f.path === path));
              setSelected(path);
              setZoom(100);
            }}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{path.split('/').pop()}</span>
          </button>
          {onAttach && (
            <button
              type="button"
              className={styles.addToChat}
              aria-label={path + ' ' + label}
              data-added={added}
              onClick={() => attach(path)}
            >
              {added ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <MessageSquarePlus size={16} aria-hidden="true" />
              )}
              <span aria-hidden="true">{label}</span>
            </button>
          )}
        </div>
      );
    });
  }

  function frame(full: boolean) {
    return (
      <div className={styles.frame}>
        <div className={styles.tree}>
          <strong>
            제공 자료 <span>{files.length}</span>
          </strong>
          <div className={styles.names}>
            {Array.from(groups, ([folder, entries]) =>
              folder ? (
                <details key={folder} open>
                  <summary>
                    <FolderOpen size={15} aria-hidden="true" />
                    {folder.slice(0, -1)}
                  </summary>
                  {list(entries)}
                </details>
              ) : (
                list(entries)
              ),
            )}
          </div>
        </div>
        <div className={styles.viewer}>
          <div className={styles.tools}>
            <span title={file.path}>{file.path}</span>
            <button
              type="button"
              aria-label="자료 축소"
              disabled={zoom <= 75}
              onClick={() => setZoom(zoom - 25)}
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              aria-label="기본 배율로 보기"
              onClick={() => setZoom(100)}
            >
              {zoom}%
            </button>
            <button
              type="button"
              aria-label="자료 확대"
              disabled={zoom >= 200}
              onClick={() => setZoom(zoom + 25)}
            >
              <Plus size={15} />
            </button>
            {onAttach && (
              <button
                type="button"
                className={styles.attach}
                title="채팅에 추가"
                aria-label={file.path + ' 채팅에 추가하기'}
                onClick={() => attach(file.path)}
              >
                <Paperclip size={15} />
                <span>채팅에 추가</span>
              </button>
            )}
            {full ? (
              <button
                type="button"
                aria-label="큰 화면 닫기"
                onClick={() => dialogRef.current?.close()}
              >
                <X size={18} />
              </button>
            ) : (
              <button
                type="button"
                aria-label="자료 크게 보기"
                title="크게 보기"
                onClick={() => {
                  setExpanded(true);
                  dialogRef.current?.showModal();
                }}
              >
                <Maximize size={16} />
              </button>
            )}
          </div>
          <div
            className={styles.scroll}
            key={file.path}
            tabIndex={0}
            role="region"
            aria-label={file.path + ' 내용'}
          >
            {content ? (
              <div
                className={styles.sheet}
                style={{ width: zoom + '%', fontSize: zoom + '%' }}
              >
                {content}
              </div>
            ) : (
              <p role="status">이 자료를 표시할 수 없어요.</p>
            )}
          </div>
        </div>
        {!full && (
          <AssessmentResizer
            axis="height"
            label="제공 자료 높이 조절"
            min={180}
            maxViewport={0.74}
          />
        )}
      </div>
    );
  }
  return (
    <section className={styles.files} aria-label="제공 자료">
      {frame(false)}
      <dialog
        className={styles.dialog}
        aria-label="제공 자료 크게 보기"
        ref={dialogRef}
        onClose={() => setExpanded(false)}
      >
        {expanded && frame(true)}
      </dialog>
    </section>
  );
}
