import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";

export function StudentJoinButton() {
  return (
    <Link
      className="join-orbit"
      href="/student-login"
      aria-label="Join live class — student access only"
    >
      <span className="join-orbit-ring join-orbit-ring-outer" aria-hidden="true" />
      <span className="join-orbit-ring join-orbit-ring-inner" aria-hidden="true" />
      <span className="join-content">
        <GraduationCap className="join-cap" size={64} strokeWidth={1.5} fill="currentColor" />
        <span className="join-title">Join class</span>
        <span className="join-student">Student only</span>
        <span className="join-arrow" aria-hidden="true">
          <ArrowRight size={20} />
        </span>
      </span>
    </Link>
  );
}
