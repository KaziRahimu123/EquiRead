import { getSession } from "@/lib/auth/authorization";
import { HomeView } from "@/components/home-view";

export default async function HomePage() {
  const session = await getSession();
  return <HomeView isAuthenticated={!!session} />;
}