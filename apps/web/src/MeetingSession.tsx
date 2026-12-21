import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  commonMeetingSlot,
  meetingAttendees,
  meetingRoom,
  personalAvailability,
  timeRange,
  type FreeWindow,
} from "../../../packages/core/meeting";

export const liveMeetingRoom = { ...meetingRoom, voice: meetingRoom.members };

type Coordination = {
  date: string;
  replies: FreeWindow[];
  appointment?: string;
  phase: "collecting" | "comparing" | "booked" | "unavailable";
};
type Session = {
  coordination: Coordination | null;
  appointment: string;
  schedule: () => void;
};

const MeetingContext = createContext<Session | null>(null);
export function useMeeting() {
  return useContext(MeetingContext)!;
}

// The demo lasts for this page visit. Closing the AI drawer does not cancel the request.
export function MeetingProvider({ children }: { children: ReactNode }) {
  const [coordination, setCoordination] = useState<Coordination | null>(null);
  const schedule = useCallback(() => {
    const date = new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      month: "long",
      day: "numeric",
      weekday: "short",
    }).format(Date.now() + 86400000);
    setCoordination(
      (current) => current ?? { date, replies: [], phase: "collecting" },
    );
  }, []);

  useEffect(() => {
    if (!coordination) return;
    const { phase, replies } = coordination;
    if (phase !== "collecting" && phase !== "comparing") return;
    // Stagger the simulated private-agent responses to show the handoff.
    const timer = window.setTimeout(
      () => {
        if (phase === "comparing") {
          const slot = commonMeetingSlot(meetingAttendees, replies);
          setCoordination({
            ...coordination,
            appointment: slot
              ? coordination.date + " " + timeRange(slot)
              : undefined,
            phase: slot ? "booked" : "unavailable",
          });
          return;
        }
        const reply = personalAvailability(meetingAttendees[replies.length]);
        if (!reply) {
          setCoordination({ ...coordination, phase: "unavailable" });
          return;
        }
        const next = [...replies, reply];
        setCoordination({
          ...coordination,
          replies: next,
          phase:
            next.length === meetingAttendees.length
              ? "comparing"
              : "collecting",
        });
      },
      phase === "comparing" ? 950 : replies.length ? 440 : 720,
    );
    return () => clearTimeout(timer);
  }, [coordination]);

  const appointment = coordination?.appointment ?? "";
  return (
    <MeetingContext.Provider value={{ coordination, schedule, appointment }}>
      {children}
    </MeetingContext.Provider>
  );
}
