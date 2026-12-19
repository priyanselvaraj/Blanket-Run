import { AnalyticsClient } from "@/components/modules/AnalyticsClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <AnalyticsClient initialState={initialState} initialAwsError={awsError} />
  );
}
