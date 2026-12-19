import { computeImpactAnalytics } from "./analytics";
import { getAppState } from "./store";
import type { AppStateSnapshot } from "./types";

export async function loadInitialPageState(): Promise<{
  initialState: AppStateSnapshot;
  awsError: string | null;
}> {
  try {
    const initialState = await getAppState();
    return { initialState, awsError: null };
  } catch (err) {
    return {
      awsError:
        err instanceof Error
          ? err.message
          : "AWS backend is not reachable or misconfigured.",
      initialState: {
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
      },
    };
  }
}
