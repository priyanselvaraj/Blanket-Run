import { RequestsClient } from "@/components/modules/RequestsClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function RequestsPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <RequestsClient initialState={initialState} initialAwsError={awsError} />
  );
}
