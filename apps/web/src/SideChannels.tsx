import { Hash } from "lucide-react";
import {
  meetingChannel,
  missedMentions,
  myMention,
} from "../../../packages/core/meeting";
import type { ChatTabs } from "./Chat";

export function SideChannels({
  tabs,
  active,
  chat,
}: {
  tabs: ChatTabs;
  active: boolean;
  chat: () => void;
}) {
  const { channels, channel } = tabs;
  function open(index: number) {
    tabs.setChannel(channels[index]);
    chat();
  }
  return (
    <section className="side-channels">
      <h2>채팅 채널</h2>
      <nav className="chat-tabs" aria-label="채팅 채널">
        {channels.map((item, index) => (
          <button
            type="button"
            className="server-row"
            key={item.id}
            aria-current={
              active && tabs.direct === null && item.id === channel.id
                ? "page"
                : undefined
            }
            onClick={() => open(index)}
            onKeyDown={(event) => {
              const count = channels.length;
              const next =
                event.key === "ArrowDown" || event.key === "ArrowRight"
                  ? (index + 1) % count
                  : event.key === "ArrowUp" || event.key === "ArrowLeft"
                    ? (index + count - 1) % count
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? count - 1
                        : -1;
              if (next < 0) return;
              event.preventDefault();
              event.currentTarget.parentElement
                ?.querySelectorAll("button")
                [next].focus();
              open(next);
            }}
          >
            <Hash size={17} />
            {item.name}
            {item.id === meetingChannel.id && (
              <span
                className="mention-total"
                title={myMention + " 멘션 " + missedMentions + "개"}
              >
                @{missedMentions}
              </span>
            )}
          </button>
        ))}
      </nav>
    </section>
  );
}
