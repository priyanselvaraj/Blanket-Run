import { DonationsClient } from "@/components/modules/DonationsClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function DonationsPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <DonationsClient initialState={initialState} initialAwsError={awsError} />
  );
}
