import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import { LogOut } from "lucide-react";

interface DashboardShellProps {
  role: "Admin" | "Lecturer" | "Student";
  name: string;
  nav: { href: string; label: string }[];
  children: ReactNode;
}

export function DashboardShell({ role, name, nav, children }: DashboardShellProps) {
  return (
    <main className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <Link className="dashboard-brand" href="/" aria-label="Green Centre homepage">
          <Image src="/institute-logo.png" alt="" width={58} height={58} />
          <span>
            <strong>Green Centre</strong>
            <small>Institute of Natural Medicine</small>
          </span>
        </Link>
        <nav className="dashboard-nav" aria-label={`${role} navigation`}>
          {nav.map((item) => (
            <Link key={item.href} href={item.href}>{item.label}</Link>
          ))}
        </nav>
        <form action="/api/auth/logout" method="post" className="dashboard-logout">
          <button type="submit">
            <LogOut size={17} aria-hidden="true" />
            Logout
          </button>
        </form>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div>
            <span>{role} dashboard</span>
            <strong>{name}</strong>
          </div>
        </header>
        <div className="dashboard-content">{children}</div>
      </section>
    </main>
  );
}
