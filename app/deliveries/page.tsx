import { DeliveriesClient } from "@/components/modules/DeliveriesClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function DeliveriesPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <DeliveriesClient initialState={initialState} initialAwsError={awsError} />
  );
}
