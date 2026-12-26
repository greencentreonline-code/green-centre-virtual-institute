import Link from "next/link";
import Image from "next/image";
import { GraduationCap, LockKeyhole } from "lucide-react";
import type { InstituteInformation } from "@/lib/types/homepage";

interface InstituteHeaderProps {
  institute: InstituteInformation;
}

export function InstituteHeader({ institute }: InstituteHeaderProps) {
  return (
    <header className="site-header">
      <Link className="brand" href="/" aria-label={`${institute.name} homepage`}>
        <Image
          className="brand-mark"
          src="/institute-logo.png"
          alt=""
          width={120}
          height={120}
          priority
        />
        <span className="brand-divider" aria-hidden="true" />
        <span className="brand-copy">
          <span className="brand-name">Greencentre Online</span>
          <span className="brand-subtitle">Institute</span>
          <span className="brand-theme">{institute.theme}</span>
        </span>
      </Link>

      <nav className="header-actions" aria-label="Account access">
        <Link className="header-login lecturer-login" href="/lecturer-login">
          <GraduationCap size={17} aria-hidden="true" />
          <span>Lecturer Login</span>
        </Link>
        <Link className="header-login admin-login" href="/admin-login">
          <LockKeyhole size={15} aria-hidden="true" />
          <span>Admin Login</span>
        </Link>
      </nav>
    </header>
  );
}
