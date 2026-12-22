// One room-independent transcript. A feed provides only labels, prompts and timed speech.
// Both rooms use the same scroll, collapse and citation behavior.
window.createRoomTranscript = function (React) {
  const el = React.createElement;
  const speakers = ["Jamie", "Ryan", "Mia", "Noah", "Lily", "Ben", "Chris"];
  return function RoomTranscript({ feed, visible }) {
    const box = React.useRef(null),
      follow = React.useRef(true);
    const [open, setOpen] = React.useState(true),
      [latest, setLatest] = React.useState(true);
    const [frame, setFrame] = React.useState({ time: "", rows: [] });
    const [focus, setFocus] = React.useState(null);
    React.useLayoutEffect(() => {
      follow.current = true;
      setFocus(null);
      setLatest(true);
    }, [feed.title]);
    React.useLayoutEffect(() => {
      if (!visible) return;
      function refresh() {
        if (document.hidden) return;
        const next = feed.read();
        setFrame((last) =>
          last.time === next.time &&
          last.rows.length === next.rows.length &&
          next.rows.every((row,i) => row === last.rows[i] ||
            row.every((value,k) => value === last.rows[i][k]))
            ? last
            : next,
        );
      }
      refresh();
      const timer = setInterval(refresh, 100);
      document.addEventListener("visibilitychange", refresh);
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", refresh);
      };
    }, [visible, feed]);
    React.useLayoutEffect(() => {
      const log = box.current;
      function resize() {
        if (follow.current && log.clientHeight)
          log.scrollTop = log.scrollHeight;
      }
      const watcher = new ResizeObserver(resize);
      watcher.observe(log);
      const reveal = (event) => {
        follow.current = false;
        setOpen(true);
        setFocus({ index: event.detail });
      };
      log.addEventListener("reveal-line", reveal);
      return () => {
        watcher.disconnect();
        log.removeEventListener("reveal-line", reveal);
      };
    }, []);
    React.useLayoutEffect(() => {
      const log = box.current;
      if (open && visible && follow.current) log.scrollTop = log.scrollHeight;
    }, [frame, open, visible]);
    React.useLayoutEffect(() => {
      if (!focus) return;
      const log = box.current,
        row = log.children[focus.index];
      if (!row) return;
      log.scrollTop = row.offsetTop - (log.clientHeight - row.offsetHeight) / 2;
      const id = setTimeout(() => setFocus(null), 4800);
      return () => clearTimeout(id);
    }, [focus]);
    function scroll() {
      const log = box.current;
      if (!log.clientHeight) return;
      follow.current = log.scrollHeight - log.scrollTop - log.clientHeight < 3;
      setLatest(follow.current);
    }
    return el(
      "article",
      { className: "live-record", "aria-label": feed.title + " 실시간 대화록" },
      el(
        "header",
        null,
        el("b", null, "실시간 대화록"),
        el("small", null, feed.title + " · " + frame.time),
        open &&
          el(
            "button",
            {
              type: "button",
              className: "transcript-jump",
              onClick: () => {
                const log = box.current;
                setFocus(null);
                log.scrollTop = latest ? 0 : log.scrollHeight;
                scroll();
              },
            },
            latest ? "처음으로" : "최신으로",
          ),
        el(
          "button",
          {
            type: "button",
            className: "transcript-fold",
            "aria-label": open ? "대화록 접기" : "대화록 펼치기",
            "aria-expanded": open,
            onClick: () => setOpen(!open),
          },
          el(
            "svg",
            {
              width: 16,
              height: 16,
              viewBox: "0 0 24 24",
              fill: "none",
              stroke: "currentColor",
              strokeWidth: 2,
              strokeLinecap: "round",
            },
            el("path", { d: "m6 15 6-6 6 6" }),
          ),
        ),
      ),
      el(
        "div",
        {
          className: "room-transcript",
          hidden: !open,
          role: "log",
          tabIndex: 0,
          "aria-label": feed.title + " 음성 대화록",
          ref: box,
          onScroll: scroll,
        },
        frame.rows.map(([name, text, time, active], index) =>
          el(
            "div",
            {
              key: index,
              "data-color": feed === window.roomFeeds["room-6"] && name === "Ryan" ? 3 : speakers.indexOf(name) % 4,
              "data-speaking": active || undefined,
              className: focus?.index === index ? "source-active" : "",
            },
            el("time", { title: "발화 시작 시간" }, time),
            el("b", null, name),
            el("span", { className: active ? "speaking-now" : "" }, text),
          ),
        ),
      ),
    );
  };
};
window.transcriptSources = (React) => {
  function jump([time, name, text]) {
    if (time === "file") return window.assignment.preview();
    const log = document.querySelector(".room-transcript");
    if (!log) return;
    const row = Array.from(log.children).find(
      (el) =>
        el.querySelector("time")?.textContent === time &&
        el.querySelector("b")?.textContent === name &&
        el.querySelector("span")?.textContent === text,
    );
    if (!row) return;
    log.dispatchEvent(
      new CustomEvent("reveal-line", {
        detail: Array.from(log.children).indexOf(row),
      }),
    );
  }
  return function Sources({ sources }) {
    React.useEffect(() => {
      if (innerWidth < 1150 || sources[0][0] === "file") return;
      const id = requestAnimationFrame(() => jump(sources[0]));
      return () => cancelAnimationFrame(id);
    }, [sources]);
    return React.createElement(
      "div",
      { className: "transcript-sources" },
      sources.map((source) =>
        React.createElement(
          "button",
          {
            key: source[0],
            type: "button",
            title: source[2],
            "aria-label": source[0] === "file" ? source[1] + " 열기" : source[1] + " " + source[0] + " 발언 보기",
            onClick: () => jump(source),
          },
          source[0] === "file" ? "▤ " + source[1] : source[1] + " " + source[0],
        ),
      ),
    );
  };
};

// Keep the question in view when a reply exceeds the available panel height.
window.alignRoomAnswer = function (log) {
  const turn = log?.lastElementChild;
  if (!turn || turn.offsetHeight < log.clientHeight - 14) return;
  const rect = log.getBoundingClientRect();
  if (rect.height)
    log.scrollTop +=
      ((turn.getBoundingClientRect().top - rect.top) * log.offsetHeight) /
        rect.height -
      8;
};
