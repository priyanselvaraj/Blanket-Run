import { BlanketRunDashboard } from "@/components/BlanketRunDashboard";
import { computeImpactAnalytics } from "@/lib/analytics";
import { getAppState } from "@/lib/store";
import type { AppStateSnapshot } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialState: AppStateSnapshot;
  let awsError: string | null = null;

  try {
    initialState = await getAppState();
  } catch (err) {
    awsError =
      err instanceof Error
        ? err.message
        : "AWS backend is not reachable or misconfigured.";
    initialState = {
      collectionPoints: [],
      shelters: [],
      donations: [],
      deliveries: [],
      activityLog: [],
      analytics: computeImpactAnalytics({
        collectionPoints: [],
        deliveries: [],
        shelters: [],
        activityLog: [],
      }),
      mode: "aws",
      syncedAt: new Date().toISOString(),
    };
  }

  return (
    <BlanketRunDashboard
      initialState={initialState}
      initialAwsError={awsError}
    />
  );
}
