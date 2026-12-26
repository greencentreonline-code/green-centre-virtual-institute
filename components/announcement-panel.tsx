import Link from "next/link";
import { Megaphone } from "lucide-react";

interface AnnouncementPanelProps {
  announcement: string | null;
}

export function AnnouncementPanel({ announcement }: AnnouncementPanelProps) {
  return (
    <section className="announcement-panel" id="announcement" aria-labelledby="announcement-heading">
      <span className="announcement-icon" aria-hidden="true">
        <Megaphone size={23} />
      </span>
      <div className="announcement-copy">
        <h2 id="announcement-heading">Important Announcement:</h2>
        <p>{announcement ?? "No new announcements at this time."}</p>
      </div>
      <span className="announcement-divider" aria-hidden="true" />
      <Link className="announcement-action" href="#class-information">
        View Details
        <span aria-hidden="true">›</span>
      </Link>
    </section>
  );
}
