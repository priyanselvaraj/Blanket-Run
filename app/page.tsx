import { BlanketRunDashboard } from "@/components/BlanketRunDashboard";
import { getAppState } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialState = await getAppState();
  return <BlanketRunDashboard initialState={initialState} />;
}
