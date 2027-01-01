import { IconPlus, IconX } from '@tabler/icons-react';
import { useRef } from 'react';
import { useConversation, useWork } from './ade-context';
import { IconButton, TextButton } from './buttons';
import { parseSource } from './staff';

/** 담당자에게 확인했거나 직접 정한 것. AI에게 한 번에 전할 수 있다. */
export function NotesPanel() {
  const { notes, changeDraft, currentSession, openSession, hasChat } =
    useWork();
  const list = useRef<HTMLUListElement>(null);
  const texts = notes.items.map((note) => note.text.trim()).filter(Boolean);
  function pass() {
    changeDraft(currentSession, (draft) => ({
      ...draft,
      quotes: [
        ...draft.quotes.filter(
          (quote) => !quote.label.startsWith('확인한 내용'),
        ),
        {
          label: `확인한 내용 ${texts.length}개`,
          text: '확인한 내용:\n' + texts.map((text) => '- ' + text).join('\n'),
        },
      ],
    }));
    openSession(currentSession);
  }
  return (
    <section
      aria-label="확인한 내용"
      className="flex max-h-[38%] shrink-0 flex-col border-t border-(--ade-line) bg-(--ade-bg) py-2"
    >
      <header className="flex items-center gap-1 pr-2.5 pl-5">
        <h2 className="flex-1 text-(length:--ade-m) font-semibold text-(--ade-ink)">
          확인한 내용
        </h2>
        <TextButton disabled={!texts.length} onClick={pass}>
          AI에게 전달
        </TextButton>
        <IconButton
          name="직접 적기"
          onClick={() => {
            notes.add('');
            // 새 줄이 그려진 뒤에 바로 쓸 수 있게 한다.
            requestAnimationFrame(() =>
              list.current
                ?.querySelector<HTMLElement>('li:last-child textarea')
                ?.focus(),
            );
          }}
        >
          <IconPlus size={16} />
        </IconButton>
      </header>
      {notes.items.length ? (
        <ul ref={list} className="min-h-0 overflow-y-auto pb-1">
          {notes.items.map((note) => (
            <li
              key={note.id}
              className="group flex items-start gap-1 py-1 pr-2.5 pl-5"
            >
              <span className="min-w-0 flex-1">
                <textarea
                  aria-label="확인한 내용"
                  rows={1}
                  maxLength={2000}
                  placeholder="내용 적기"
                  value={note.text}
                  onChange={(event) => notes.edit(note.id, event.target.value)}
                  className="block field-sizing-content [font-family:inherit] w-full resize-none rounded-[6px] border-0 bg-transparent p-0 text-(length:--ade-m) leading-[1.6] focus-visible:outline-none"
                />
                <Source source={note.source} />
              </span>
              <button
                type="button"
                aria-label="지우기"
                onClick={() => notes.remove(note.id)}
                className="grid size-6 shrink-0 place-items-center rounded-[6px] text-(--ade-muted) opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-(--ade-hover) focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
              >
                <IconX size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-1.5 text-(length:--ade-m) text-(--ade-muted)">
          {hasChat
            ? '담당자의 답이나 직접 정한 것을 적어 두세요. AI는 담당자와 나눈 대화를 볼 수 없으니 필요한 내용은 직접 전달하세요.'
            : '직접 정한 것과 그 이유를 적어 두세요.'}
        </p>
      )}
    </section>
  );
}

/** 어디에서 옮긴 내용인지. 누르면 그 말이 있는 대화로 간다. */
function Source({ source }: { readonly source?: string }) {
  const { openChat, hasChat } = useWork();
  const { talks } = useConversation();
  const style = 'text-(length:--ade-s) text-(--ade-muted)';
  const at = source === undefined ? undefined : parseSource(source);
  const talk = talks.find(({ person }) => person.id === at?.person);
  if (!at || !talk) {
    return hasChat && <span className={style}>직접 적음</span>;
  }
  return (
    <button
      type="button"
      aria-label={talk.person.name + '의 답 보기'}
      onClick={() => openChat(at.person, at.index)}
      className={style + ' hover:underline'}
    >
      {talk.person.name}
    </button>
  );
}
