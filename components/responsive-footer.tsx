import Link from "next/link";
import type { InstituteInformation } from "@/lib/types/homepage";

interface ResponsiveFooterProps {
  institute: InstituteInformation;
}

export function ResponsiveFooter({ institute }: ResponsiveFooterProps) {
  return (
    <footer className="site-footer">
      <span className="footer-brand">{institute.name}</span>
      <span>{institute.theme}</span>
      <Link href="/student-login">Student access</Link>
    </footer>
  );
}
