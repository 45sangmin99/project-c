import { useState, type ReactNode } from 'react';
import {
  Bell,
  BellOff,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Ellipsis,
  MessageCircle,
  MessageCirclePlus,
  Search,
  Settings,
  UserRound,
  UserRoundPlus,
  X,
} from 'lucide-react';
import { Face, KakaoRoom, type Message, type Person } from './kakao-room';
import type { Problem } from './solver';

const LABELS = {
  friends: '친구',
  chats: '채팅',
  more: '더보기',
  settings: '설정',
  profile: '프로필 수정',
  add: '친구 추가',
};
type Tab = keyof typeof LABELS;

const NAV_BUTTON =
  'relative grid h-10 w-11 shrink-0 place-items-center rounded-[9px] hover:bg-[#0000000a] hover:text-[#565658] aria-pressed:text-[#222224]';
const BADGE =
  'min-w-[18px] rounded-full bg-[#ff522f] px-1 text-center text-[11px] font-semibold leading-[18px] text-[#fff]';
const HEADER_BUTTON =
  'relative z-2 grid size-8 place-items-center rounded-[9px] hover:bg-[#f2f2f3] aria-pressed:bg-[#f1f1f2]';
const ROW =
  'flex w-full items-center gap-3 rounded-[9px] px-2 py-2 text-left hover:bg-[#f5f5f6] active:bg-[#ececef]';
const FIELD =
  'mt-1.5 w-full rounded-[8px] border border-[#dedee2] bg-[#fff] px-3 py-2.5 text-[13px] text-[#191919] focus:border-[#999] focus:outline-none';
const TIME_FORMAT = new Intl.DateTimeFormat('ko-KR', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

type ChatProblem = Pick<Problem, 'id' | 'client' | 'request'>;

function initializeRooms(problem: ChatProblem): Record<number, Message[]> {
  const now = Date.now();
  function earlier(minutes: number) {
    return TIME_FORMAT.format(now - minutes * 60_000);
  }
  return {
    5:
      problem.id === '1007'
        ? [
            { body: '오전 10시에 대기 시간이 특히 길어요.', time: earlier(6) },
            {
              body: '대기 고객이 몰리면 다른 시간대의 인원을 옮겨도 될까요?',
              mine: true,
              time: earlier(5),
            },
            {
              body: '네, 전체 인원은 그대로 두고 시간대별 배치를 조정해 주세요.',
              time: earlier(4),
            },
          ]
        : [{ body: problem.request, time: earlier(4) }],
    6: [{ body: '개선안, 함께 살펴볼까요?', time: earlier(38) }],
    7: [{ body: '이번 주 일정을 확인해 주세요.', time: earlier(15) }],
  };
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
  const [isOpen, setIsOpen] = useState(true);
  return (
    <section className="py-1.5">
      <button
        className="mx-2 flex w-[calc(100%-16px)] items-center gap-1 border-t border-[#ededee] pt-2.5 pb-1 text-[11.5px] font-medium text-[#707074] hover:text-[#191919]"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {title} <span className="text-[#929295]">{count}</span>
        <ChevronUp
          className={isOpen ? 'ml-auto' : 'ml-auto rotate-180'}
          size={14}
        />
      </button>
      {isOpen && children}
    </section>
  );
}

export function KakaoTalk({ problem }: { readonly problem: ChatProblem }) {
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
  const [rooms, setRooms] = useState(() => initializeRooms(problem));
  const [recent, setRecent] = useState([5, 7, 6]);
  const [unread, setUnread] = useState([5, 7]);
  const [seen, setSeen] = useState<number[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [room, setRoom] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [search, setSearch] = useState<string | null>(null);
  const isChatList = tab === 'chats';
  const isForm = tab === 'add' || tab === 'profile';
  const hasSearch = tab === 'friends' || isChatList;
  const query = search?.trim().toLowerCase() ?? '';
  const updates = [1, 2, 3, 4];
  const friends = people
    .map((_, i) => i)
    .slice(1)
    .sort((a, b) => people[a].name.localeCompare(people[b].name, 'ko'));
  const newCount = fresh.filter((id) => !seen.includes(id)).length;

  function go(next: Tab) {
    setTab(next);
    setRoom(null);
    setSearch(null);
  }

  function select(id: number) {
    setSearch(null);
    setRoom(id);
    setSeen((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setUnread((prev) => prev.filter((i) => i !== id));
  }

  function send() {
    if (room === null) {
      return;
    }
    const body = drafts[room]?.trim();
    if (!body) {
      return;
    }
    const answer =
      room === 5 && problem.id === '1007'
        ? /인원|사람/.test(body)
          ? '인원 증원 없이 조정해 주시면 됩니다.'
          : '네, 결과는 시간대별로 비교해서 알려 주세요.'
        : room === 5
          ? problem.request
          : '메시지 확인했어요. 고마워요!';
    const time = TIME_FORMAT.format(new Date());
    setRooms({
      ...rooms,
      [room]: [
        ...(rooms[room] ?? []),
        { body, mine: true, time },
        { body: answer, time },
      ],
    });
    setRecent([room, ...recent.filter((i) => i !== room)]);
    setDrafts({ ...drafts, [room]: '' });
  }

  function row(id: number) {
    const person = people[id];
    const last = rooms[id]?.at(-1);
    const caption = isChatList ? last?.body : person.status;
    return (
      <button
        key={id}
        className={ROW + (isChatList ? ' min-h-[76px]' : '')}
        onClick={() => select(id)}
      >
        <Face person={person} size={isChatList ? 46 : 39} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <b className="truncate text-[13px] font-medium">{person.name}</b>
            {isChatList && (
              <time className="ml-auto shrink-0 text-[11px] text-[#838386]">
                {last?.time}
              </time>
            )}
          </span>
          {caption && (
            <span className="flex items-center gap-2 text-[12px] leading-[17px] text-[#747478]">
              <span
                className={
                  isChatList ? 'line-clamp-2 flex-1 break-all' : 'truncate'
                }
              >
                {caption}
              </span>
              {isChatList && unread.includes(id) && (
                <span
                  className={BADGE + ' self-start'}
                  aria-label="읽지 않은 메시지 1개"
                >
                  1
                </span>
              )}
            </span>
          )}
        </span>
      </button>
    );
  }

  const profile = (
    <button
      className={ROW + ' gap-3 py-3'}
      onClick={() => go('profile')}
      aria-label="프로필 수정"
    >
      <Face person={people[0]} size={54} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <b className="truncate text-[13px] font-medium">{people[0].name}</b>
        {people[0].status && (
          <span className="truncate text-[12px] text-[#747478]">
            {people[0].status}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center -space-x-1.5">
        {updates.slice(0, 2).map((id) => (
          <span
            className="overflow-hidden rounded-[40%] ring-2 ring-[#fff]"
            key={id}
          >
            <Face person={people[id]} size={22} />
          </span>
        ))}
      </span>
      <ChevronRight className="-ml-2 text-[#999]" size={15} />
    </button>
  );

  function list() {
    if (isChatList || query) {
      const matching = (isChatList ? recent : friends).filter((id) =>
        (people[id].name + people[id].status).toLowerCase().includes(query),
      );
      return matching.length ? (
        matching.map(row)
      ) : (
        <div
          role="status"
          className="flex flex-col items-center gap-3 py-12 text-[#7a7a7d]"
        >
          <Search size={28} strokeWidth={1.4} />
          검색 결과가 없습니다.
        </div>
      );
    }
    if (tab === 'friends') {
      return (
        <>
          {profile}
          <Group title="업데이트한 친구" count={updates.length}>
            <div className="flex gap-[clamp(8px,5cqw,20px)] px-2 pt-1.5 pb-1">
              {updates.map((id) => (
                <button
                  className="flex min-w-0 max-w-[41px] flex-1 flex-col items-center gap-1.5 rounded-[9px] py-1 text-[11.5px] hover:bg-[#f5f5f6]"
                  key={id}
                  onClick={() => select(id)}
                >
                  <span className="relative flex">
                    <Face person={people[id]} size={41} />
                    {!seen.includes(id) && (
                      <span className="absolute top-0 left-0 size-[6px] rounded-full bg-[#ff522f] ring-[1.5px] ring-[#fff]" />
                    )}
                  </span>
                  {people[id].name}
                </button>
              ))}
            </div>
          </Group>
          <Group title="새로운 친구" count={fresh.length}>
            {fresh.map(row)}
          </Group>
          <Group title="생일인 친구" count={1}>
            {row(8)}
          </Group>
          <Group title="즐겨찾는 친구" count={1}>
            {row(7)}
          </Group>
          <Group title="친구" count={friends.length}>
            {friends.map(row)}
          </Group>
        </>
      );
    }
    if (tab === 'more' || tab === 'settings') {
      return (
        <>
          {profile}
          <div className="mx-2 my-2 border-t border-[#ededee]" />
          <button
            className={ROW + ' py-3.5'}
            onClick={() => setIsMuted(!isMuted)}
          >
            {isMuted ? <BellOff size={18} /> : <Bell size={18} />}
            {bellLabel}
          </button>
          <button className={ROW + ' py-3.5'} onClick={() => go('add')}>
            <UserRoundPlus size={18} />
            친구 추가
            <ChevronRight className="ml-auto text-[#aaa]" size={15} />
          </button>
        </>
      );
    }
    const own = tab === 'profile';
    return (
      <form
        key={tab}
        className="grid gap-4 p-2 text-[12px] text-[#59595c]"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const name = String(form.get('name') ?? '').trim();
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
        {own && (
          <div className="flex justify-center">
            <Face person={people[0]} size={64} />
          </div>
        )}
        <label>
          이름
          <input
            required
            autoFocus
            pattern=".*\S.*"
            className={FIELD}
            maxLength={16}
            name="name"
            defaultValue={own ? people[0].name : ''}
          />
        </label>
        <label>
          {own ? '상태 메시지' : '메모'}
          <input
            className={FIELD}
            maxLength={50}
            name="status"
            defaultValue={own ? people[0].status : ''}
          />
        </label>
        <div className="flex justify-end gap-2 text-[13px] font-medium text-[#191919]">
          <button
            type="button"
            className="rounded-panel bg-[#f3f3f4] px-5 py-2 hover:bg-[#ececee]"
            onClick={() => go('friends')}
          >
            취소
          </button>
          <button
            className="rounded-panel bg-[#fee500] px-5 py-2 hover:bg-[#f8dc00]"
            type="submit"
          >
            {own ? '저장' : '추가'}
          </button>
        </div>
      </form>
    );
  }

  if (room !== null) {
    return (
      <KakaoRoom
        key={room}
        person={people[room]}
        messages={rooms[room] ?? []}
        draft={drafts[room] ?? ''}
        onDraft={(value) => setDrafts({ ...drafts, [room]: value })}
        onSend={send}
        onBack={() => setRoom(null)}
      />
    );
  }

  const bellLabel = isMuted ? '알림 켜기' : '알림 끄기';
  const action = isChatList ? '새 채팅' : '친구 추가';
  return (
    <div className="flex min-h-0 flex-1 bg-[#fff] text-[13px] text-[#191919] [color-scheme:light]">
      <nav
        aria-label="카카오톡 메뉴"
        className="flex w-(--kbar) shrink-0 flex-col items-center overflow-y-auto border-r border-[#00000008] bg-[#f6f6f6] pt-[58px] pb-4 text-[#909094] [scrollbar-width:none]"
      >
        <button
          className={NAV_BUTTON}
          aria-label="친구"
          title="친구"
          aria-pressed={tab === 'friends' || isForm}
          onClick={() => go('friends')}
        >
          <UserRound size={24} fill="currentColor" strokeWidth={1.8} />
          {newCount > 0 && (
            <span
              className={
                BADGE + ' absolute top-0 left-[55%] ring-2 ring-[#f6f6f6]'
              }
            >
              {newCount}
            </span>
          )}
        </button>
        <button
          className={NAV_BUTTON + ' my-3.5'}
          aria-label="채팅"
          title="채팅"
          aria-pressed={isChatList}
          onClick={() => go('chats')}
        >
          <MessageCircle size={22} fill="currentColor" />
          {unread.length > 0 && (
            <span
              className={
                BADGE + ' absolute top-0 left-[55%] ring-2 ring-[#f6f6f6]'
              }
            >
              {unread.length}
            </span>
          )}
        </button>
        <button
          className={NAV_BUTTON}
          aria-label="더보기"
          title="더보기"
          aria-pressed={tab === 'more'}
          onClick={() => go('more')}
        >
          <Ellipsis strokeWidth={3.4} size={24} />
        </button>
        <button
          aria-label={bellLabel}
          title={bellLabel}
          className={NAV_BUTTON + ' mt-auto text-[#636367]'}
          onClick={() => setIsMuted(!isMuted)}
        >
          {isMuted ? <BellOff size={19} /> : <Bell size={19} />}
        </button>
        <button
          className={NAV_BUTTON + ' text-[#636367]'}
          aria-label="설정"
          title="설정"
          aria-pressed={tab === 'settings'}
          onClick={() => go('settings')}
        >
          <Settings size={20} />
        </button>
      </nav>
      <div className="mx-auto flex min-w-0 max-w-[640px] flex-1 flex-col">
        <div className="flex h-[54px] shrink-0 items-center gap-2 pr-3 pl-5">
          {isForm && (
            <button
              aria-label="뒤로"
              className={HEADER_BUTTON + ' -ml-2'}
              onClick={() => go('friends')}
            >
              <ChevronLeft size={20} />
            </button>
          )}
          <h2 className="mr-auto text-[16px] font-bold tracking-[-0.04em] text-[#171719]">
            {LABELS[tab]}
          </h2>
          {hasSearch && (
            <>
              <button
                className={HEADER_BUTTON}
                aria-label="검색"
                aria-pressed={search !== null}
                title="검색"
                onClick={() => setSearch(search === null ? '' : null)}
              >
                <Search size={20} />
              </button>
              <button
                className={HEADER_BUTTON}
                aria-label={action}
                title={action}
                onClick={() => go(isChatList ? 'friends' : 'add')}
              >
                {isChatList ? (
                  <MessageCirclePlus size={20} />
                ) : (
                  <UserRoundPlus size={20} />
                )}
              </button>
            </>
          )}
        </div>
        {search !== null && (
          <div className="mx-4 mb-2 flex shrink-0 items-center gap-2 rounded-[9px] bg-[#f3f3f5] px-2.5 text-[#7f7f82]">
            <Search size={15} />
            <input
              autoFocus
              type="search"
              aria-label="카카오톡 검색"
              placeholder="이름 검색"
              className="h-8 min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-[#191919] outline-none focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                  setSearch(null);
                }
              }}
            />
            {search && (
              <button
                aria-label="검색어 지우기"
                className="grid size-4 place-items-center rounded-full bg-[#a8a8ac] text-[#fff]"
                onClick={() => setSearch('')}
              >
                <X size={11} strokeWidth={3} />
              </button>
            )}
          </div>
        )}
        <div
          key={tab}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-2 [scrollbar-width:thin]"
        >
          {list()}
        </div>
      </div>
    </div>
  );
}
