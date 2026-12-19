import { BlanketRunDashboard } from "@/components/BlanketRunDashboard";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function CoordinatorDashboardPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <BlanketRunDashboard
      initialState={initialState}
      initialAwsError={awsError}
      defaultTab="coordinator"
    />
  );
}
