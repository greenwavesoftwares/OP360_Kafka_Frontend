import { getCurrentUser } from "../../UserModuleUpdated/helper";
import { getPendingApprovalsForSelfJob } from "../../SelfJobCreation/SelfJobCreationAPI";
import { useAsyncData } from "../shared/useJobActivityData";

/** Self jobs waiting for the signed-in reviewer: a flat list of AutoJob rows (same call as the earlier page). */
export function useSelfJobs() {
  const { data, loading, error, refreshing, reload } = useAsyncData(
    async () => (await getPendingApprovalsForSelfJob(getCurrentUser())) ?? [],
    true,
    [],
  );
  return { selfJobs: data ?? [], loading, error, refreshing, reload };
}
