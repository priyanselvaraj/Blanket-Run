import { SheltersClient } from "@/components/modules/SheltersClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function SheltersPage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <SheltersClient initialState={initialState} initialAwsError={awsError} />
  );
}
