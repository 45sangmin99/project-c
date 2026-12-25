import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { ALL_APPS, APPS, AppIcon } from './icons';
import type { AppId } from './icons';
import { INBOX } from './mailbox';
import { RESOURCES } from './scenario';
import styles from './spotlight.module.css';

type SpotlightProps = {
  onOpen: (id: AppId) => void;
  onFile: (file: string) => void;
  onMail: (id: string) => void;
  onClose: () => void;
};

const ALIASES: Record<AppId, string> = {
  files: '파인더 파일',
  brief: '메일 이메일',
  chat: '슬랙',
  agent: '코덱스',
  claude: '클로드',
  browser: '사파리 브라우저',
  sheet: 'Numbers 넘버스',
  notes: 'Notes 노트',
  code: 'Terminal 터미널',
  settings: '시스템 설정 Settings',
};

type Result = {
  icon: AppId;
  title: string;
  detail: string;
  keywords: string;
  open: () => void;
};

function normalize(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/\s+/g, '');
}

export function Spotlight({ onOpen, onFile, onMail, onClose }: SpotlightProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const keyword = normalize(query);

  const entries: Result[] = [
    ...ALL_APPS.map((id) => ({
      icon: id,
      title: APPS[id],
      detail: '응용 프로그램',
      keywords: ALIASES[id],
      open: () => onOpen(id),
    })),
    ...RESOURCES.map(({ name, file }) => ({
      icon: 'sheet' as const,
      title: name,
      detail: file,
      keywords: file,
      open: () => onFile(file),
    })),
    ...INBOX.map(({ id, subject, sender, team }) => ({
      icon: 'brief' as const,
      title: subject,
      detail: sender,
      keywords: sender + ' ' + team,
      open: () => onMail(id),
    })),
  ];
  const results = keyword
    ? entries.filter((entry) =>
        [entry.title, entry.keywords].some((value) =>
          normalize(value).includes(keyword),
        ),
      )
    : [];
  const current = results[index];

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [index, query]);

  function launch(result: Result) {
    onClose();
    result.open();
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (
      !current ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      launch(current);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((index + step + results.length) % results.length);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Spotlight 검색"
      className={styles.dialog}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={styles.search}>
        <Search aria-hidden="true" size={26} strokeWidth={1.9} />
        <input
          role="combobox"
          aria-label="Spotlight 검색"
          placeholder="Spotlight 검색"
          autoComplete="off"
          spellCheck={false}
          aria-controls={listId}
          aria-expanded={Boolean(results.length)}
          aria-autocomplete="list"
          aria-activedescendant={current ? listId + '-' + index : undefined}
          value={query}
          onKeyDown={navigate}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
        />
        <button
          type="button"
          title="닫기 (Esc)"
          aria-label="Spotlight 닫기"
          onClick={onClose}
        >
          <X size={13} strokeWidth={3} />
        </button>
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label="검색 결과"
        className={styles.results}
        hidden={!results.length}
      >
        {results.map((result, position) => (
          <button
            type="button"
            key={result.icon + '-' + result.title}
            role="option"
            tabIndex={-1}
            id={listId + '-' + position}
            aria-selected={position === index}
            ref={position === index ? selectedRef : null}
            onClick={() => launch(result)}
          >
            <AppIcon id={result.icon} />
            <span>{result.title}</span>
            <small>{result.detail}</small>
            {position === index && (
              <CornerDownLeft size={15} aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
      {keyword && !results.length && (
        <div className={styles.empty} role="status">
          검색 결과가 없습니다.
        </div>
      )}
    </dialog>
  );
}
