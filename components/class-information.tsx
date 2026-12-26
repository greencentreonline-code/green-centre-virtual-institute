import { CalendarDays, Clock3, Megaphone, UserRound, BookOpen } from "lucide-react";
import type { ClassSession } from "@/lib/types/homepage";

interface ClassInformationProps {
  classSession: ClassSession | null;
  announcement: string | null;
}

export function ClassInformation({ classSession, announcement }: ClassInformationProps) {
  const statusLabel = classSession
    ? {
        live: "Live",
        scheduled: "Upcoming",
        paused: "Paused",
        ended: "Ended",
        inactive: "No class scheduled",
      }[classSession.status]
    : "No class scheduled";
  const dateLabel = classSession?.classDate
    ? formatClassDate(classSession.classDate, classSession.timeZone)
    : "Not scheduled";
  const visibleAnnouncement = classSession?.announcement || announcement;

  return (
    <section className="class-section" id="class-information" aria-labelledby="class-heading">
      <div className="class-panel glass-panel">
        <h2 id="class-heading" className="sr-only">Published class information</h2>

        <div className="class-info-row">
          <span className="class-info-icon lecturer-icon"><UserRound size={34} strokeWidth={2.4} /></span>
          <div>
            <span className="class-info-heading">
              <span className="class-info-label">Lecturer:</span>
            </span>
            <strong>{classSession?.lecturerName ?? "Lecturer information will be announced."}</strong>
          </div>
        </div>

        <div className="class-info-row">
          <BookOpen className="class-info-icon" size={39} strokeWidth={2.2} />
          <div>
            <span className="class-info-heading">
              <span className="class-info-label">Current Class Topic:</span>
              <span className={`class-status-badge class-status-${classSession?.status ?? "inactive"}`}>{statusLabel}</span>
            </span>
            <strong>{classSession?.topicTitle ?? "Class topic will be announced."}</strong>
          </div>
        </div>

        <div className="class-info-row">
          <CalendarDays className="class-info-icon" size={38} strokeWidth={2.2} />
          <div>
            <span className="class-info-label">Class Date &amp; Starting Time:</span>
            <strong>{dateLabel} · {formatClassTime(classSession?.startsAt, classSession?.timeZone)}</strong>
          </div>
        </div>

        <div className="class-info-row">
          <Clock3 className="class-info-icon" size={39} strokeWidth={2.2} />
          <div>
            <span className="class-info-label">Class Ending Time:</span>
            <strong>{formatClassTime(classSession?.endsAt, classSession?.timeZone)}</strong>
          </div>
        </div>

        <div className="class-info-row announcement-row">
          <Megaphone className="class-info-icon" size={38} strokeWidth={2.2} />
          <div>
            <span className="class-info-label">Announcement:</span>
            <strong>{visibleAnnouncement ?? "No new announcements at the moment."}</strong>
          </div>
        </div>
      </div>
    </section>
  );
}

function formatClassDate(value: string, timeZone: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return "Not scheduled";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function formatClassTime(value: string | null | undefined, timeZone: string | undefined) {
  if (!value) return "Not scheduled";
  const formatted = value.slice(0, 5);
  return `${formatted} ${timeZone === "Africa/Lagos" ? "WAT" : `(${timeZone ?? "local time"})`}`;
}
