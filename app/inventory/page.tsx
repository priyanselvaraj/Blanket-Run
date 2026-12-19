import { InventoryClient } from "@/components/modules/InventoryClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <InventoryClient initialState={initialState} initialAwsError={awsError} />
  );
}
