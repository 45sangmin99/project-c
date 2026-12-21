import { useLayoutEffect, useRef, useState } from "react";
import {
  BellRing,
  CalendarCheck,
  ChevronRight,
  RotateCcw,
  Sparkles,
  Volume2,
} from "lucide-react";
import { useMeeting } from "./MeetingSession";
import { meetingChannel, meetingRoom } from "../../../packages/core/meeting";
import { people } from "../../../packages/core/catalog";
import { Face } from "./HomeFeed";
import { briefMessages, receivedCount } from "./briefMessages";
import "./briefing.css";

const total = receivedCount.toLocaleString("ko-KR");
const count = briefMessages.length;
let welcomed = !!location.hash && location.hash !== "#/";

// Coming back from a DM or a server should not interrupt navigation.
export function useWelcomeBriefing(home: boolean) {
  const [playing, setPlaying] = useState<"welcome" | "replay" | null>(() =>
    home && !welcomed ? "welcome" : null,
  );
  useLayoutEffect(() => {
    if (home) welcomed = true;
  }, [home]);
  return { playing, setPlaying };
}

function Summary({ index, clips }: { index: number; clips: number }) {
  const item = briefMessages[index];
  const { coordination, appointment } = useMeeting();
  if (item.meeting) {
    return (
      <>
        <span className="brief-number">{index + 1}</span>
        <span className={coordination ? "brief-booked" : "brief-alert"}>
          {coordination ? <CalendarCheck size={17} /> : <BellRing size={17} />}
        </span>
        <span className="brief-copy">
          <b>
            {coordination
              ? appointment
                ? `다음 ${meetingChannel.name} 확정`
                : meetingChannel.name + " 종료"
              : item.title}
          </b>
          <small>
            {coordination
              ? appointment || "회의 기록 보기"
              : `친구 ${meetingRoom.members.length}명이 ${people[0].name}님을 부르고 있어요`}
          </small>
        </span>
        {coordination ? (
          <ChevronRight size={16} />
        ) : (
          <span className="brief-join">
            <Volume2 size={16} />
            <span>음성 참여</span>
          </span>
        )}
      </>
    );
  }
  const ago =
    item.minutes < 60
      ? item.minutes + "분"
      : Math.floor(item.minutes / 60) + "시간";
  return (
    <>
      <span className="brief-number">{index + 1}</span>
      <Face id={item.author} />
      <span className="brief-copy">
        <b>
          {item.title}
          {item.clips && " " + clips + "개"}
        </b>
        <small>
          {people[item.author].name} ·{" "}
          {item.clips ? "AI 하이라이트" : "개인 DM"} · {ago} 전
        </small>
      </span>
      <ChevronRight aria-hidden size={16} />
    </>
  );
}

type Props = ReturnType<typeof useWelcomeBriefing> & {
  clips: number;
  open: (index: number) => void;
};

export function Briefing({ clips, open, playing, setPlaying }: Props) {
  const { coordination, appointment } = useMeeting();
  const list = useRef<HTMLOListElement>(null);
  const intro = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    if (!playing || !intro.current || !list.current) return;
    const dialog = intro.current;
    const target = list.current;
    const main = target.closest("main")!;
    main.scrollTop = 0;
    dialog.showModal();
    const reduced =
      playing === "welcome" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dispose = playRecap(dialog, target, main, reduced, () =>
      setPlaying(null),
    );
    return () => {
      dispose();
      dialog.close();
    };
  }, [playing, setPlaying]);

  return (
    <section className="home-brief" aria-labelledby="brief-title">
      <div className="brief-heading">
        <h2 id="brief-title">
          확인할 것 <span>{count}</span>
        </h2>
        <button
          className="brief-replay"
          aria-label="RAON 메시지 요약 다시 보기"
          onClick={() => setPlaying("replay")}
        >
          <RotateCcw size={14} /> 요약 다시 보기
        </button>
      </div>
      <ol ref={list} className="brief-grid" data-playing={!!playing}>
        {briefMessages.map((item, i) => (
          <li key={item.title}>
            <button
              className="brief-item"
              title={
                item.meeting && coordination
                  ? appointment || "회의 기록 보기"
                  : item.text
              }
              onClick={() => open(i)}
            >
              <Summary index={i} clips={clips} />
            </button>
          </li>
        ))}
      </ol>
      {playing && (
        <dialog
          ref={intro}
          className="recap-intro"
          aria-labelledby="recap-greeting"
          aria-describedby="recap-total recap-promise"
          onCancel={(event) => {
            event.preventDefault();
            setPlaying(null);
          }}
        >
          <div className="recap-veil" />
          <div className="recap-arrival">
            <div className="recap-brand">
              <Sparkles size={20} /> RAON
            </div>
            <h2 id="recap-greeting">{people[0].name}님, 오랜만에 오셨네요!</h2>
            <p id="recap-total">
              그동안 메시지가 <strong>{total}개</strong> 왔어요.
            </p>
            <div className="recap-stack" aria-hidden="true">
              {briefMessages.slice(0, 3).map((item) => (
                <div className="recap-message" key={item.title}>
                  <Face id={item.author} />
                  <div>
                    <b>{people[item.author].name}</b>
                    <span>
                      {item.meeting && coordination
                        ? appointment || "회의가 끝났어요."
                        : item.text}
                    </span>
                  </div>
                  <small>{item.minutes}분 전</small>
                </div>
              ))}
            </div>
            <p id="recap-promise">
              중요한 내용만 <strong>제가 정리해 드릴게요.</strong>
            </p>
          </div>
          <div className="recap-sift" aria-hidden="true">
            <Sparkles size={40} />
            <strong>{count}개</strong>
          </div>
          <div className="recap-result" inert>
            <div className="recap-result-heading">
              <div className="recap-brand">
                <Sparkles size={20} /> RAON
              </div>
              <p>
                {total}개 중 <strong>중요한 메시지 {count}개</strong>를
                골랐어요.
              </p>
            </div>
            <ol className="brief-grid">
              {briefMessages.map((item, i) => (
                <li key={item.title}>
                  <button
                    type="button"
                    className="brief-item"
                    onClick={() => {
                      setPlaying(null);
                      open(i);
                    }}
                  >
                    <Summary index={i} clips={clips} />
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <button className="recap-skip" onClick={() => setPlaying(null)}>
            건너뛰기 <ChevronRight size={16} />
          </button>
        </dialog>
      )}
    </section>
  );
}

// Keep the animation on the document timeline so background tabs can pause it.
function playRecap(
  dialog: HTMLDialogElement,
  target: HTMLOListElement,
  main: HTMLElement,
  reduced: boolean,
  done: () => void,
) {
  const animations: Animation[] = [];
  function animate(
    element: Element,
    frames: Keyframe[],
    delay: number,
    duration: number,
    easing = "cubic-bezier(.22,.76,.23,1)",
  ) {
    const animation = element.animate(
      reduced
        ? frames.map(({ opacity, offset }) => ({ opacity, offset }))
        : frames,
      { delay, duration, easing, fill: "both" },
    );
    animations.push(animation);
    return animation;
  }
  const find = (selector: string) => dialog.querySelector(selector)!;
  const reveal = [
    { opacity: 0, transform: "translateY(14px)" },
    { opacity: 1, transform: "none" },
  ];
  const fade = [{ opacity: 1 }, { opacity: 0 }];

  // First show the volume of unread messages. RAON offers to sort them a beat later.
  animate(find(".recap-arrival .recap-brand"), reveal, 0, 420);
  animate(find("#recap-greeting"), reveal, 70, 440);
  animate(find("#recap-total"), reveal, 190, 500);
  dialog.querySelectorAll(".recap-message").forEach((message, i) => {
    const delay = 390 + i * 180;
    const duration = 2930 - delay;
    animate(
      message,
      [
        {
          opacity: 0,
          transform: "translateY(23px) scale(.93)",
          easing: "ease-out",
        },
        { opacity: 1, transform: "none", offset: 390 / duration },
        {
          opacity: 1,
          transform: "none",
          offset: 1 - 490 / duration,
          easing: "ease-in-out",
        },
        {
          opacity: 0,
          transform: "translateY(" + (1 - i) * 95 + "%) scale(.48)",
        },
      ],
      delay,
      duration,
      "linear",
    );
  });
  animate(find("#recap-promise"), reveal, 1320, 440);
  animate(
    find(".recap-arrival"),
    [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: "translateY(-24px) scale(.95)" },
    ],
    2640,
    440,
    "ease-in",
  );
  animate(
    find(".recap-sift"),
    [
      { opacity: 0, transform: "scale(.6)" },
      { opacity: 1, transform: "scale(1.05)", offset: 0.34 },
      { opacity: 1, transform: "scale(1)", offset: 0.72 },
      { opacity: 0, transform: "translateY(-18px) scale(.85)" },
    ],
    2740,
    820,
    "ease-in-out",
  );
  // A returning user can jump into the live meeting during the recap.
  animate(find(".recap-result-heading"), reveal, 3390, 420).onfinish = () =>
    find(".recap-result").removeAttribute("inert");
  const rows = Array.from(dialog.querySelectorAll(".brief-grid li"));
  rows.forEach((row, i) => {
    animate(
      row,
      [
        { opacity: 0, transform: "translateY(-15px) scale(.95)" },
        { opacity: 1, transform: "none" },
      ],
      3580 + i * 78,
      400,
    );
  });

  // Measure both grids after the entrance for the current viewport and sidebar.
  function land() {
    const bounds = main.getBoundingClientRect();
    // On short phones the room preview can cover the entire viewport.
    if (target.children[2].getBoundingClientRect().bottom > bounds.bottom) {
      main.scrollTop +=
        target.parentElement!.getBoundingClientRect().top - bounds.top - 12;
    }
    const destinations = Array.from(target.children, (item) =>
      item.getBoundingClientRect(),
    );
    const sources = rows.map((row) => row.getBoundingClientRect());
    const down = destinations[0].top > sources[0].top;
    const sharedLayout =
      (sources[0].top === sources[1].top) ===
      (destinations[0].top === destinations[1].top);
    animate(find(".recap-veil"), fade, 0, 540);
    animate(find(".recap-result-heading"), fade, 0, 260);
    animate(find(".recap-skip"), fade, 0, 240);
    rows.forEach((row, i) => {
      const from = sources[i];
      const to = destinations[i];
      if (reduced || !sharedLayout) {
        animate(row, fade, i * 28, 220);
        const arrival = animate(target.children[i], reveal, 165 + i * 57, 310);
        if (i === rows.length - 1) arrival.onfinish = done;
        return;
      }
      // Move the leading edge first so the rows never have to cross.
      const order = down ? rows.length - 1 - i : i;
      const transform = `translate3d(${to.left - from.left}px, ${to.top - from.top}px, 0) scale(${to.width / from.width}, ${to.height / from.height})`;
      const delay = order * 36;
      animate(
        row,
        [
          { transform: "none", opacity: 1 },
          { opacity: 1, offset: to.bottom > bounds.bottom ? 0.32 : 0.95 },
          { transform, opacity: 0 },
        ],
        delay,
        570,
        "cubic-bezier(.34,.04,.18,1)",
      );
      const settled = animate(
        target.children[i],
        [{ opacity: 0 }, { opacity: 1 }],
        delay + 370,
        200,
      );
      if (order === rows.length - 1) settled.onfinish = done;
    });
  }

  const pause = () => {
    for (const animation of animations) {
      if (animation.playState === "finished") continue;
      if (document.hidden) animation.pause();
      else animation.play();
    }
  };
  const lastReveal = animations.at(-1)!;
  lastReveal.effect!.updateTiming({ endDelay: 850 });
  lastReveal.onfinish = land;
  document.addEventListener("visibilitychange", pause);
  if (document.hidden) pause();
  return () => {
    document.removeEventListener("visibilitychange", pause);
    animations.forEach((animation) => {
      animation.onfinish = null;
      animation.cancel();
    });
  };
}
