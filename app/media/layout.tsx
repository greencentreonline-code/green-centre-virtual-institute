import { redirect } from "next/navigation";
import { getInstitutionSession } from "@/lib/auth/get-session";

export default async function MediaLayout({ children }: { children: React.ReactNode }) {
  const session = await getInstitutionSession();
  if (!session || session.profile.role !== "media") redirect("/media-login");
  return <>{children}</>;
}
