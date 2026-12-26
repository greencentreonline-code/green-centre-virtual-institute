import type { HomepageContent } from "@/lib/types/homepage";
import { Play, FileText, BarChart3, ShieldCheck } from "lucide-react";
import { ClassInformation } from "@/components/class-information";
import { InstituteHeader } from "@/components/institute-header";
import { StudentJoinButton } from "@/components/student-join-button";

interface HomepageProps {
  content: HomepageContent;
}

export function Homepage({ content }: HomepageProps) {
  return (
    <main className="home-shell">
      <div className="page-container">
        <InstituteHeader institute={content.institute} />

        <div className="hero-heading">
          <div className="welcome-marquee" aria-label="Welcome to Greencentre Online Platform">
            <span>WELCOME TO GREENCENTRE ONLINE PLATFORM</span>
          </div>
        </div>

        <section className="hero-section" aria-label="Today’s class">
          <div className="class-column">
            <ClassInformation classSession={content.classSession} announcement={content.announcement} />
          </div>
          <div className="join-column">
            <StudentJoinButton />
          </div>
        </section>

        <section className="feature-strip" aria-label="Platform features">
          <div><Play size={38} fill="currentColor" /><span>Live Online<br />Classes</span></div>
          <div><FileText size={38} /><span>Access Learning<br />Materials</span></div>
          <div><BarChart3 size={38} fill="currentColor" /><span>Track Your<br />Progress</span></div>
          <div><ShieldCheck size={38} /><span>Secure &amp; Reliable<br />Platform</span></div>
        </section>
      </div>
    </main>
  );
}
