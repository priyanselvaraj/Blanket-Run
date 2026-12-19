import { ActivityClient } from "@/components/modules/ActivityClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <ActivityClient initialState={initialState} initialAwsError={awsError} />
  );
}
