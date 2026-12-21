import { useState } from "react";
import {
  BriefcaseBusiness,
  ChevronRight,
  Gamepad2,
  Layers,
  MessageCircle,
  X,
} from "lucide-react";
import { people, presence, type Room } from "../../../packages/core/catalog";
import { friendDetails } from "../../../packages/core/friendProfiles";
import { Glyph, useStored } from "./shared";
import "./friendProfile.css";

const tabs = [
  { id: "games", label: "게임", Icon: Gamepad2 },
  { id: "work", label: "작업", Icon: BriefcaseBusiness },
  { id: "shared", label: "공통 서버", Icon: Layers },
] as const;

type Props = {
  user: (typeof people)[number];
  sharedRooms: Room[];
  enter: (room: Room) => void;
  onClose: () => void;
  openDraft?: boolean;
};

export function FriendProfile({
  user,
  sharedRooms,
  enter,
  onClose,
  openDraft = false,
}: Props) {
  const [tab, selectTab] = useState<(typeof tabs)[number]["id"]>("games");
  const [writing, setWriting] = useState(openDraft);
  const [drafts, setDrafts] = useStored<Record<number, string>>("drafts", {});
  const status = presence(user.id);
  const { genres, style, recent, work } = friendDetails[user.id];
  const playing = tab === "games";
  const played: [string, number][] = [[user.game, user.hours], ...recent];

  return (
    <section className="friend-spot" aria-label={user.name + " 프로필"}>
      <div className="friend-top">
        <Glyph id={user.id} size={56} />
        <div aria-live="polite">
          <h1>{user.name}</h1>
          <small>
            <i className="online" data-status={status} />
            {status}
          </small>
        </div>
        <button
          className="circle"
          aria-label="메시지 초안"
          title="메시지 초안"
          aria-expanded={writing}
          onClick={() => setWriting(!writing)}
        >
          <MessageCircle size={18} />
        </button>
        <button
          className="circle"
          title="홈으로 돌아가기"
          aria-label="프로필 닫기"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      {writing && (
        <div className="edit">
          <div className="between">
            <small>메시지 초안 · 이 기기에만 저장</small>
            <a href={"#/dm/" + user.id} className="dm-link">
              DM 열기 <ChevronRight size={15} />
            </a>
          </div>
          <input
            autoFocus
            aria-label={user.name + "에게 메시지 작성"}
            maxLength={2000}
            value={drafts[user.id] ?? ""}
            onChange={(e) =>
              setDrafts({ ...drafts, [user.id]: e.target.value })
            }
            placeholder={user.name + "에게 메시지 작성"}
          />
        </div>
      )}
      <div className="friend-tabs" role="tablist" aria-label="친구 정보">
        {tabs.map(({ id, label, Icon }, i) => (
          <button
            key={id}
            id={"friend-tab-" + id}
            role="tab"
            aria-selected={id === tab}
            aria-controls="friend-panel"
            tabIndex={id === tab ? 0 : -1}
            onClick={() => selectTab(id)}
            onKeyDown={(event) => {
              let next;
              if (event.key === "ArrowRight") next = (i + 1) % tabs.length;
              else if (event.key === "ArrowLeft")
                next = (i + tabs.length - 1) % tabs.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = tabs.length - 1;
              else return;
              event.preventDefault();
              selectTab(tabs[next].id);
              document.getElementById("friend-tab-" + tabs[next].id)?.focus();
            }}
          >
            <Icon size={17} /> {label}
          </button>
        ))}
      </div>
      <div
        className="friend-panel"
        key={user.id + tab}
        role="tabpanel"
        id="friend-panel"
        aria-labelledby={"friend-tab-" + tab}
        tabIndex={0}
      >
        {tab === "shared" ? (
          sharedRooms.length ? (
            sharedRooms.map((room) => (
              <button
                key={room.id}
                className="option"
                onClick={() => enter(room)}
              >
                <Glyph server id={room.art} size={32} />
                {room.name}
                <small>
                  {room.voice.length
                    ? room.voice.length + "명 대화 중"
                    : "서버 입장"}
                </small>
                <ChevronRight size={16} />
              </button>
            ))
          ) : (
            <p>함께 있는 서버가 없어요.</p>
          )
        ) : (
          <>
            <dl>
              <dt>{playing ? "좋아하는 장르" : "작업 분야"}</dt>
              <dd className="friend-tags">
                {(playing ? genres : work.fields).map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </dd>
              <dt>{playing ? "플레이 성향" : "작업 스타일"}</dt>
              <dd>{playing ? style : work.style}</dd>
            </dl>
            <h2>
              {playing ? "많이 한 게임" : "자주 쓰는 도구"}
              {playing && <small>최근 2주</small>}
            </h2>
            {playing
              ? played.map(([name, hours]) => (
                  <div className="friend-item" key={name}>
                    <span>{name}</span>
                    <meter
                      min={0}
                      max={user.hours}
                      value={hours}
                      aria-label={name + " 플레이 시간"}
                    />
                    <small>{hours}시간</small>
                  </div>
                ))
              : work.tools.map(([tool, use]) => (
                  <div className="friend-item" key={tool}>
                    <span>{tool}</span>
                    <small>{use}</small>
                  </div>
                ))}
          </>
        )}
      </div>
    </section>
  );
}
