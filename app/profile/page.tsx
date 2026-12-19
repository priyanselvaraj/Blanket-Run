import { ProfileClient } from "@/components/modules/ProfileClient";
import { loadInitialPageState } from "@/lib/page-state";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { initialState, awsError } = await loadInitialPageState();
  return (
    <ProfileClient initialState={initialState} initialAwsError={awsError} />
  );
}
