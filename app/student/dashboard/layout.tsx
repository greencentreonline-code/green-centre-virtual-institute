import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { getInstitutionSession } from "@/lib/auth/get-session";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "student") redirect("/student-login");
  return (
    <DashboardShell
      role="Student"
      name={session.profile.full_name}
      nav={[
        { href: "/student/dashboard", label: "Overview" },
        { href: "/student/dashboard/classes", label: "Classes" },
        { href: "/student/dashboard/materials", label: "Learning materials" },
        { href: "/student/dashboard/attendance", label: "Attendance" },
      ]}
    >
      {children}
    </DashboardShell>
  );
}
