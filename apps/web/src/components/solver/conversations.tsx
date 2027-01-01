import { type ReactNode } from 'react';
import {
  BookOpenText,
  ClipboardCheck,
  ListChecks,
  MessagesSquare,
  Hash,
  UserRound,
  Users,
} from 'lucide-react';

import { getThread, type Contact, type Studio } from './solver';
import styles from './studio.module.css';
import desktop from './desktop.module.css';
import { WindowPane } from './mac-desktop/window-pane';
import type { SidebarState } from './mac-desktop/app-frame';

function Avatar({ contact }: { contact: Contact }) {
  const Icon =
    contact.channel === '평가'
      ? ClipboardCheck
      : contact.channel === '기획'
        ? UserRound
        : Users;
  return (
    <span className={styles.avatar} data-person={contact.person}>
      <Icon size={16} />
    </span>
  );
}
type HistoryListProps = {
  contacts: Contact[];
  term: string;
  studio: Studio;
  openContact: (person: string, index?: number) => void;
};
export function HistoryList({
  contacts,
  term,
  studio,
  openContact,
}: HistoryListProps) {
  const rows = contacts
    .map((contact) => {
      const thread = getThread(studio, contact.person);
      const latest = thread.turns.at(-1);
      const index = term
        ? thread.turns.findLastIndex((turn) =>
            (turn.question + ' ' + turn.reply).toLowerCase().includes(term),
          )
        : -1;
      const match = thread.turns[index];
      if (
        !match &&
        !(contact.person + ' ' + contact.role).toLowerCase().includes(term)
      ) {
        return null;
      }
      const preview = match
        ? match.question.toLowerCase().includes(term)
          ? match.question
          : match.reply
        : (latest?.reply ?? contact.role);
      const offset = preview.toLowerCase().indexOf(term);
      return {
        time: latest?.time ?? 0,
        button: (
          <button
            key={contact.person}
            className={styles.thread}
            onClick={() => openContact(contact.person, index)}
          >
            <Avatar contact={contact} />
            <span>
              <b>{contact.person}</b> <small>{thread.turns.length}회</small>
              <span>
                {offset > 12 ? '…' + preview.slice(offset - 5) : preview}
              </span>
            </span>
            {latest && (
              <time>
                {new Date(latest.time).toLocaleTimeString('ko-KR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            )}
          </button>
        ),
      };
    })
    .filter((row) => row !== null);
  return rows.length ? (
    rows.sort((a, b) => b.time - a.time).map((row) => row.button)
  ) : (
    <p>일치하는 대화가 없습니다.</p>
  );
}

export function SlackPane({
  sidebarOpen,
  closeDrawer,
  person,
  messenger,
  onArchive,
  children,
}: SidebarState & {
  readonly person: string;
  readonly messenger: {
    contacts: Contact[];
    onSelect: (person: string) => void;
  };
  readonly onArchive: () => void;
  readonly children: ReactNode;
}) {
  return (
    <WindowPane
      sidebarOpen={sidebarOpen}
      sidebarLabel="Slack 대화"
      sidebar={
        <>
          <strong className={desktop.section}>다이렉트 메시지</strong>
          {messenger.contacts.map((entry) => {
            const Icon =
              entry.channel === '업무'
                ? Hash
                : entry.channel === '평가'
                  ? ListChecks
                  : BookOpenText;
            return (
              <button
                key={entry.person}
                className={desktop.contact + ' yl-rail-item'}
                title={entry.person}
                aria-label={entry.person}
                aria-current={person === entry.person ? 'page' : undefined}
                onClick={() => {
                  closeDrawer();
                  messenger.onSelect(entry.person);
                }}
              >
                <Icon size={16} />
                <span>{entry.person}</span>
              </button>
            );
          })}
          <button
            className={desktop.contact + ' yl-rail-item'}
            title="대화 기록"
            aria-label="대화 기록"
            onClick={() => {
              closeDrawer();
              onArchive();
            }}
          >
            <MessagesSquare size={16} />
            <span>대화 기록</span>
          </button>
        </>
      }
    >
      <div className={styles.studio + ' ' + desktop.channel}>
        <h2 className={desktop.topic + ' yl-heading'}>
          <Hash size={18} />
          <span title={person}>{person}</span>
          <button
            className={styles.icon}
            aria-label="대화 기록 열기"
            title="대화 기록"
            onClick={onArchive}
          >
            <MessagesSquare size={18} />
          </button>
        </h2>
        {children}
      </div>
    </WindowPane>
  );
}
