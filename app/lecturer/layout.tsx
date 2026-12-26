import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { getInstitutionSession } from "@/lib/auth/get-session";

export default async function LecturerLayout({ children }: { children: React.ReactNode }) {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "lecturer") redirect("/lecturer-login");

  return (
    <DashboardShell
      role="Lecturer"
      name={session.profile.full_name}
      nav={[
        { href: "/lecturer", label: "Overview" },
        { href: "/lecturer/classes", label: "Assigned classes" },
        { href: "/lecturer/attendance", label: "Attendance" },
        { href: "/lecturer/materials", label: "Learning materials" },
      ]}
    >
      {children}
    </DashboardShell>
  );
}
