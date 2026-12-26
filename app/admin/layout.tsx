import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { getInstitutionSession } from "@/lib/auth/get-session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "admin") redirect("/admin-login");

  return (
    <DashboardShell
      role="Admin"
      name={session.profile.full_name}
      nav={[
        { href: "/admin", label: "Overview" },
        { href: "/admin/students", label: "Students" },
        { href: "/admin/lecturers", label: "Lecturers" },
        { href: "/admin/student-codes", label: "Student Access Codes" },
        { href: "/admin/lecturer-codes", label: "Lecturer Access Codes" },
        { href: "/admin/classes", label: "Classes" },
        { href: "/admin/monitor", label: "Live monitoring" },
        { href: "/admin/announcements", label: "Announcements" },
        { href: "/admin/materials", label: "Learning materials" },
        { href: "/admin/attendance", label: "Attendance" },
        { href: "/admin/history", label: "Class History" },
        { href: "/admin/settings", label: "Settings" },
      ]}
    >
      {children}
    </DashboardShell>
  );
}
