import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import {
  Bell,
  BellOff,
  ChevronLeft,
  ChevronUp,
  Ellipsis,
  MessageCircle,
  MessageCirclePlus,
  Plus,
  Search,
  Settings,
  UserRound,
  UserRoundPlus,
} from 'lucide-react';
import type { Problem } from './solver';

const LABELS = {
  friends: 'Friends',
  chats: 'Chats',
  more: 'More',
  settings: '설정',
  profile: '프로필 수정',
  add: '친구 추가',
};
type Tab = keyof typeof LABELS;
type Person = {
  readonly name: string;
  readonly status: string;
  readonly avatar: string;
};
type Message = { readonly body: string; readonly mine?: boolean };
const BADGE =
  'absolute left-[53%] top-0 min-w-[17px] rounded-full bg-[#fa5320] px-1 text-center text-[10px] font-semibold leading-[17px] text-white';
const BUTTON =
  'grid h-9 w-11 place-items-center rounded-panel hover:bg-[#e8e8e8]';
const INPUT =
  'w-full min-w-0 rounded-panel border border-[#dedee2] bg-white px-2 py-1.5 text-[12px] text-black';
function Face({
  person,
  size = 38,
}: {
  readonly person: Person;
  readonly size?: number;
}) {
  return (
    <Image
      width={size}
      height={size}
      unoptimized
      draggable={false}
      className="shrink-0 rounded-[40%]"
      alt=""
      src={'/solver/avatar-' + person.avatar + '.svg'}
    />
  );
}
function Group({
  title,
  count,
  children,
}: {
  readonly title: string;
  readonly count: number;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="border-t border-[#eee] pt-2 pb-2.5">
      <button
        className="mb-1 flex h-6 w-full items-center gap-1 text-[12px] text-[#757578]"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {title} <span>{count}</span>
        <ChevronUp
          className={open ? 'ml-auto' : 'ml-auto rotate-180'}
          size={16}
        />
      </button>
      {open && children}
    </section>
  );
}
export function KakaoTalk({ problem }: { readonly problem: Problem }) {
  const [tab, setTab] = useState<Tab>('friends');
  const [people, setPeople] = useState<Person[]>([
    { name: '이지우', status: '오늘도 한 걸음씩', avatar: 'me' },
    { name: '김도윤', status: '좋은 하루 보내세요', avatar: 'lime' },
    { name: '한서진', status: '🌕', avatar: 'night' },
    { name: '박민지', status: '', avatar: 'mint' },
    { name: '정유진', status: '산책 중', avatar: 'sky' },
    { name: problem.client, status: problem.request, avatar: 'lilac' },
    { name: '이준호', status: '서비스 기획', avatar: 'sea' },
    {
      name: '운영팀',
      status: '운영과 관련된 공지를 공유합니다.',
      avatar: 'team',
    },
    { name: '윤지수', status: '오늘 생일', avatar: 'peach' },
  ]);
  const [fresh, setFresh] = useState([5, 6]);
  const [rooms, setRooms] = useState<Record<number, Message[]>>({
    5:
      problem.id === '1007'
        ? [
            { body: '오전 10시에 대기 시간이 특히 길어요.' },
            {
              mine: true,
              body: '대기 고객이 몰리면 다른 시간대의 인원을 옮겨도 될까요?',
            },
            {
              body: '네, 전체 인원은 그대로 두고 시간대별 배치를 조정해 주세요.',
            },
          ]
        : [{ body: problem.request }],
    6: [{ body: '개선안, 함께 살펴볼까요?' }],
    7: [{ body: '이번 주 일정을 확인해 주세요.' }],
  });
  const [recent, setRecent] = useState([5, 7, 6]);
  const [unread, setUnread] = useState([5, 7]);
  const [seen, setSeen] = useState<number[]>([]);
  const [muted, setMuted] = useState(false);
  const [room, setRoom] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [search, setSearch] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const current = room === null ? tab : 'chats';
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [room, rooms]);
  function go(next: Tab) {
    setTab(next);
    setRoom(null);
    setSearch(null);
  }
  function select(id: number) {
    if (id === 0) {
      go('profile');
      return;
    }
    setRoom(id);
    setSearch(null);
    setSeen((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setUnread((prev) => prev.filter((i) => i !== id));
  }
  function send() {
    if (room === null) return;
    const body = drafts[room]?.trim();
    if (!body) return;
    const answer =
      room === 5 && problem.id === '1007'
        ? /인원|사람/.test(body)
          ? '인원 증원 없이 조정해 주시면 됩니다.'
          : '네, 결과는 시간대별로 비교해서 알려 주세요.'
        : room === 5
          ? problem.request
          : '메시지 확인했어요. 고마워요!';
    setRooms({
      ...rooms,
      [room]: [...(rooms[room] ?? []), { body, mine: true }, { body: answer }],
    });
    setRecent([room, ...recent.filter((i) => i !== room)]);
    setDrafts({ ...drafts, [room]: '' });
  }
  function row(i: number) {
    const person = people[i],
      caption = tab === 'chats' ? rooms[i]?.at(-1)?.body : person.status;
    return (
      <button
        key={i}
        className="flex w-full items-center gap-2.5 rounded-panel py-1.5 text-left hover:bg-[#f4f4f4]"
        onClick={() => select(i)}
      >
        <Face person={person} />
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="truncate font-medium">{person.name}</b>
          <small className="truncate text-[11px] text-[#737373]">
            {caption}
          </small>
        </span>
        {tab === 'chats' && unread.includes(i) && (
          <span className="rounded-full bg-[#fa5320] px-1.5 text-[10px] text-white">
            1
          </span>
        )}
      </button>
    );
  }
  const ids = people.map((_, i) => i).slice(1);
  const searchButton = (
    <button
      type="button"
      aria-label="검색"
      onClick={() => setSearch(search === null ? '' : null)}
    >
      <Search size={19} />
    </button>
  );
  const filter = search !== null && (
    <input
      type="search"
      autoFocus
      aria-label="카카오톡 검색"
      placeholder={room === null ? '이름 검색' : '메시지 검색'}
      className={INPUT}
      value={search}
      onChange={(e) => setSearch(e.target.value)}
    />
  );
  const notifications = (
    <button
      aria-label={muted ? '알림 켜기' : '알림 끄기'}
      className={BUTTON + ' mt-auto text-[#56565a]'}
      onClick={() => setMuted(!muted)}
    >
      {muted ? <BellOff size={19} /> : <Bell size={19} />}
    </button>
  );
  function list() {
    if (tab === 'chats' || search) {
      const matching = (tab === 'chats' ? recent : ids).filter((i) =>
        (people[i].name + people[i].status).includes(search?.trim() ?? ''),
      );
      return matching.length ? matching.map(row) : <p>검색 결과가 없습니다.</p>;
    }
    if (tab === 'friends') {
      return (
        <>
          <div className="flex items-center gap-2.5 pt-1 pb-3">
            <Face person={people[0]} size={46} />
            <div className="flex min-w-0 flex-1 flex-col">
              <b className="truncate font-medium">{people[0].name}</b>
              <small className="truncate text-[11px] text-[#777]">
                {people[0].status}
              </small>
            </div>
            <button
              onClick={() => go('profile')}
              className="inline-flex items-center gap-1 rounded-full border border-[#e4e4e6] px-2 py-1 text-[12px]"
            >
              Profile <Plus size={13} />
            </button>
          </div>
          <Group title="Friends with Updates" count={4}>
            <div className="flex gap-[3cqw] py-1">
              {[1, 2, 3, 4].map((i) => (
                <button
                  className="relative flex w-[12cqw] flex-col items-center gap-1 text-[11.5px]"
                  key={i}
                  onClick={() => select(i)}
                >
                  {!seen.includes(i) && (
                    <i className="absolute top-0 left-1 size-[5px] rounded-full bg-[#fa5320] ring-1 ring-white" />
                  )}
                  <Face person={people[i]} size={35} />
                  {people[i].name}
                </button>
              ))}
            </div>
          </Group>
          <Group title="New" count={fresh.length}>
            {fresh.map(row)}
          </Group>
          <Group title="Favorites" count={1}>
            {row(7)}
          </Group>
          <Group title="Friends with Birthdays" count={1}>
            {row(8)}
          </Group>
          <Group title="Friends" count={ids.length}>
            {ids.map(row)}
          </Group>
        </>
      );
    }
    if (tab === 'more' || tab === 'settings') {
      return (
        <div className="grid gap-4 text-left">
          {row(0)}
          <button onClick={() => go('profile')}>프로필 수정</button>
          <button onClick={() => setMuted(!muted)}>
            {muted ? '알림 켜기' : '알림 끄기'}
          </button>
          <button onClick={() => go('add')}>친구 추가</button>
        </div>
      );
    }
    const own = tab === 'profile';
    return (
      <form
        key={tab}
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const name = String(form.get('name') ?? '').trim();
          if (!name) return;
          const status = String(form.get('status') ?? '').trim();
          if (own) {
            setPeople([{ ...people[0], name, status }, ...people.slice(1)]);
          } else {
            setFresh([people.length, ...fresh]);
            setPeople([...people, { name, status, avatar: 'mint' }]);
          }
          go('friends');
        }}
      >
        <label>
          이름
          <input
            required
            className={INPUT}
            maxLength={16}
            name="name"
            defaultValue={own ? people[0].name : ''}
          />
        </label>
        <label>
          {own ? '상태 메시지' : '메모'}
          <input
            className={INPUT}
            maxLength={50}
            name="status"
            defaultValue={own ? people[0].status : ''}
          />
        </label>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => go('friends')}>
            취소
          </button>
          <button
            className="rounded-panel bg-[#ffe500] px-3 py-1.5"
            type="submit"
          >
            {own ? '저장' : '추가'}
          </button>
        </div>
      </form>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 bg-white text-[12.5px] text-[#191919] [color-scheme:light]">
      <div className="flex w-(--kbar) shrink-0 flex-col items-center gap-1.5 overflow-auto border-r border-[#e8e8e8] bg-[#f5f5f5] pt-9 pb-2 text-[#939395]">
        <button
          className={BUTTON + ' relative aria-pressed:text-black'}
          aria-label="친구"
          aria-pressed={current === 'friends'}
          onClick={() => go('friends')}
        >
          <UserRound size={21} fill="currentColor" />
          <span className={BADGE}>{fresh.length}</span>
        </button>
        <button
          className={BUTTON + ' relative aria-pressed:text-black'}
          aria-label="채팅"
          aria-pressed={current === 'chats'}
          onClick={() => go('chats')}
        >
          <MessageCircle size={21} fill="currentColor" />
          {unread.length > 0 && <span className={BADGE}>{unread.length}</span>}
        </button>
        <button
          className={BUTTON + ' relative aria-pressed:text-black'}
          aria-label="더보기"
          aria-pressed={current === 'more'}
          onClick={() => go('more')}
        >
          <Ellipsis strokeWidth={3.4} size={23} />
          <i className="absolute top-1.5 right-2 size-[5px] rounded-full bg-[#fa5320]" />
        </button>
        {notifications}
        <button
          className={BUTTON + ' text-[#56565a]'}
          aria-label="설정"
          onClick={() => go('settings')}
        >
          <Settings size={19} />
        </button>
      </div>
      {room === null ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center gap-4 px-[4.5cqw]">
            <h2 className="mr-auto text-[18px] font-bold text-black">
              {LABELS[tab]}
            </h2>
            {(tab === 'friends' || tab === 'chats') && (
              <>
                {searchButton}
                <button
                  aria-label={tab === 'friends' ? '친구 추가' : '새 채팅'}
                  onClick={() => go(tab === 'friends' ? 'add' : 'friends')}
                >
                  {tab === 'friends' ? (
                    <UserRoundPlus size={19} />
                  ) : (
                    <MessageCirclePlus size={19} />
                  )}
                </button>
              </>
            )}
          </div>
          {filter && <div className="px-4 pb-1">{filter}</div>}
          <div className="min-h-0 flex-1 overflow-auto px-[4.5cqw] pb-3">
            {list()}
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col bg-[#b9cddd]">
          <div className="flex h-[52px] shrink-0 items-center gap-1.5 border-b border-[#28345b17] px-2">
            <button
              className="relative z-2"
              aria-label="목록으로"
              onClick={() => go(tab)}
            >
              <ChevronLeft size={19} />
            </button>
            <Face person={people[room]} size={32} />
            <span className="mr-auto truncate">
              <b>{people[room].name}</b>
              <small className="block text-[10px]">모의 대화</small>
            </span>
            {searchButton}
          </div>
          {filter}
          <div className="flex-1 overflow-auto p-4" ref={logRef}>
            {(rooms[room] ?? [])
              .filter((m) => m.body.includes(search ?? ''))
              .map((m, i) => (
                <p
                  key={i}
                  className={
                    'mb-3 w-fit max-w-[80%] rounded-[11px] px-2.5 py-2 ' +
                    (m.mine
                      ? 'ml-auto rounded-tr-small bg-[#ffe934]'
                      : 'rounded-tl-small bg-white')
                  }
                >
                  {m.body}
                </p>
              ))}
          </div>
          <form
            className="flex shrink-0 gap-2 bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              aria-label="카카오톡 메시지"
              placeholder="메시지 입력"
              className="min-w-0 flex-1 border-0 p-0"
              value={drafts[room] ?? ''}
              onChange={(e) => setDrafts({ ...drafts, [room]: e.target.value })}
            />
            <button className="rounded-panel bg-[#ffe934] px-4 py-1.5">
              전송
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
