import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AudioLines,
  Eye,
  FileText,
  LoaderCircle,
  Maximize,
  MessageSquare,
  MicOff,
  Minimize,
  Minus,
  MonitorUp,
  Plus,
  Users,
  X,
} from "lucide-react";
import { people } from "../../../packages/core/catalog";
import { meetingChannel, presenter } from "../../../packages/core/meeting";
import { Glyph } from "./shared";
import { Odin } from "./Odin";
import { AudioControls, type VoiceState } from "./Voice";
import { TripPaper } from "./TripWorkspace";
import type { TripBoard } from "./useTripBoard";
import "./shareStage.css";

function Participants({ ids, muted }: { ids: number[]; muted: boolean }) {
  return (
    <div className="stream-people" role="group" aria-label="회의 참여자">
      {ids.map((id) => {
        const speaker = id === 8;
        const sharing = id === presenter.id;
        const micOff = id === 0 && muted;
        const label = people[id].name + (id === 0 ? " (나)" : "");
        const status = speaker
          ? "발화 중"
          : sharing
            ? "화면 공유 중"
            : micOff
              ? "마이크 꺼짐"
              : "";
        return (
          <div
            className="stream-person"
            key={id}
            data-person={id}
            data-speaking={speaker || undefined}
            title={status ? label + " · " + status : label}
          >
            <Glyph id={id} size={34} />
            <span className="stream-name">{people[id].name}</span>
            {status && (
              <span className="stream-status" aria-label={status}>
                {sharing ? (
                  <MonitorUp size={14} />
                ) : micOff ? (
                  <MicOff size={14} />
                ) : (
                  <span className="meeting-wave">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </span>
            )}
          </div>
        );
      })}
      <Odin tile />
    </div>
  );
}

export function ShareStage({
  board,
  voice,
  chat,
  saved,
}: {
  board: TripBoard;
  voice: VoiceState;
  chat: () => void;
  saved: (version: number) => void;
}) {
  const channel = voice.all.find((item) => item.id === meetingChannel.id);
  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [tiles, showTiles] = useState(true);
  const [zoom, scale] = useState(100);
  const [full, setFull] = useState(false);
  const [expanded, expand] = useState(false);
  const wide = full || expanded;
  useLayoutEffect(() => {
    if (board.failure && canvas.current) canvas.current.scrollTop = 0;
  }, [board.failure]);
  useEffect(() => {
    const onChange = () =>
      setFull(document.fullscreenElement === stage.current);
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.isComposing &&
        !event.defaultPrevented
      )
        expand(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  async function toggleScreen() {
    if (expanded) return expand(false);
    if (!stage.current) return;
    if (document.fullscreenElement === stage.current) {
      await document.exitFullscreen();
      return;
    }
    try {
      await stage.current.requestFullscreen();
    } catch {
      // Embedded browsers can decline native fullscreen. Keep the in-app view usable.
      expand(true);
    }
  }
  async function publish() {
    const result = await board.publish();
    if (result && stage.current) saved(result.version);
  }
  const toggleLabel = tiles ? "참여자 숨기기" : "참여자 보기";
  const fullLabel = wide ? "전체 화면 종료" : "전체 화면";
  const title = channel ? presenter.name + "의 화면 공유" : "여행 회의 초안";
  return (
    <section
      ref={stage}
      className="share-stage"
      aria-label={title}
      data-expanded={expanded || undefined}
    >
      <header className="stream-header">
        <MonitorUp className="stream-symbol" size={21} />
        <h2>{title}</h2>
        {channel && <span className="stream-live">LIVE</span>}
        <button
          className="trip-publish"
          disabled={!board.socket || board.saving}
          onClick={publish}
        >
          {board.saving ? (
            <LoaderCircle size={16} className="meeting-spin" />
          ) : (
            <FileText size={16} />
          )}
          {board.saving ? "저장 중" : "문서화"}
        </button>
        <button
          className="stream-close"
          onClick={chat}
          title="채팅으로 돌아가기"
          aria-label="채팅으로 돌아가기"
        >
          <X size={20} />
        </button>
      </header>
      <div className="stream-content">
        <div className="stream-display">
          <div className="shared-window">
            <div className="window-bar">
              <span className="window-lights" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="window-name">
                <FileText size={14} />
                {meetingChannel.name} · 공동 편집
              </span>
              <div className="window-zoom" role="group" aria-label="문서 배율">
                <button
                  disabled={zoom <= 70}
                  aria-label="문서 축소"
                  title="문서 축소"
                  onClick={() => scale(zoom - 10)}
                >
                  <Minus size={14} />
                </button>
                <button
                  className="zoom-level"
                  aria-label="원래 크기로"
                  title="원래 크기로"
                  onClick={() => scale(100)}
                >
                  {zoom}%
                </button>
                <button
                  disabled={zoom >= 150}
                  aria-label="문서 확대"
                  title="문서 확대"
                  onClick={() => scale(zoom + 10)}
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
            <div className="trip-canvas" ref={canvas}>
              {board.failure && (
                <div className="trip-error" role="alert">
                  {board.failure}
                </div>
              )}
              {board.socket ? (
                <div className="shared-page" style={{ zoom: zoom / 100 }}>
                  <TripPaper board={board} />
                </div>
              ) : (
                <div className="trip-empty" role="status">
                  <LoaderCircle className="meeting-spin" size={26} />
                  <b>공유 문서에 연결 중</b>
                </div>
              )}
            </div>
          </div>
        </div>
        {channel && tiles && (
          <Participants ids={channel.ids} muted={voice.muted} />
        )}
      </div>
      <footer className="stream-dock">
        <button
          className="stream-chat"
          title="채팅 보기"
          aria-label="채팅 보기"
          onClick={chat}
        >
          <MessageSquare size={18} />
          <span>채팅</span>
        </button>
        {channel?.here ? (
          <AudioControls voice={voice} onLeave={chat} />
        ) : channel ? (
          <span className="stream-viewing">
            <Eye size={16} />
            시청 중
          </span>
        ) : (
          <span className="stream-viewing">
            <AudioLines size={16} />
            회의 종료
          </span>
        )}
        <div className="stream-actions">
          {channel && (
            <button
              aria-pressed={tiles}
              className="stream-toggle"
              aria-label={toggleLabel}
              title={toggleLabel}
              onClick={() => showTiles(!tiles)}
            >
              <Users size={18} />
            </button>
          )}
          <button
            className="stream-full"
            title={fullLabel}
            aria-label={fullLabel}
            onClick={toggleScreen}
          >
            {wide ? <Minimize size={19} /> : <Maximize size={19} />}
          </button>
        </div>
      </footer>
    </section>
  );
}
