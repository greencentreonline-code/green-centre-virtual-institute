import { Homepage } from "@/components/homepage";
import { getPublicHomepage } from "@/lib/homepage/get-public-homepage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const content = await getPublicHomepage();
  return <Homepage content={content} />;
}
