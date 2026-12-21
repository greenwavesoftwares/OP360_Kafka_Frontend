import dayjs from "dayjs";
import { Modal as AntdModal, Button } from "antd";
import { deleteData, getData } from "../../Logbook/OfflineLogbook/indexedDb";
import { SaveTransaction } from "../../Logbook/LogbookApi";
import { fetchCurrentUser } from "../shared/currentUser_V2";

/**
 * Before an activity is completed: deal with a logbook transaction that could not be saved earlier
 * (kept offline in IndexedDB when the save failed).
 *
 *  - Someone else is still saving it          -> message, returns false (activity must not be completed)
 *  - Nothing unsaved                           -> returns true
 *  - Unsaved data of this user                 -> asks: Restore (save it now) or Close with previous transaction
 *                                                (discard the offline copy). Returns true when resolved, false when
 *                                                the dialog is dismissed or saving fails.
 *
 * @param {{ jobId: string, activityId: string, errorMsg?: string, errorBy?: string }} activity
 *        errorMsg / errorBy come from the activity row (set by the server when a save failed)
 * @param {(text: string, severity: string) => void} onMessage
 * @returns {Promise<boolean>}
 */
export async function confirmUnsavedTransaction({ jobId, activityId, errorMsg, errorBy }, onMessage = () => {}) {
  const fail = (text) => onMessage(text, "error");
  const currentUser = String(fetchCurrentUser() ?? "").toLowerCase();

  const anotherUserSaving = errorMsg?.length > 0 && errorBy && errorBy.toLowerCase() !== currentUser;
  if (anotherUserSaving) {
    fail("Logbook Transaction is not saved. Kindly wait for the transaction to be saved by the given user.");
    return false;
  }

  try {
    const stored = await getData(jobId, activityId);
    if (!stored?.errorMsg?.length) return true; // nothing unsaved

    const { savedAt, payload } = stored;

    return new Promise((resolve) => {
      const close = (modal, result) => {
        modal.destroy();
        resolve(result);
      };

      const modal = AntdModal.confirm({
        title: "Unsaved Transaction Found",
        content: `Do you want to restore the unsaved data logged at ${dayjs(savedAt).format(
          "YYYY-MM-DD HH:mm",
        )} and save it to transactions?`,
        centered: true,
        closable: true,
        onCancel: () => resolve(false),
        footer: [
          <div key="footer-buttons" style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
            <Button
              danger
              onClick={async () => {
                try {
                  await deleteData(jobId, activityId);
                  close(modal, true);
                } catch (error) {
                  console.error("Failed to delete previous transaction:", error);
                  close(modal, false);
                }
              }}
            >
              Close with Previous Transaction
            </Button>

            <Button
              type="primary"
              onClick={async () => {
                try {
                  const status = await SaveTransaction(payload);
                  if (status !== 200) {
                    fail("Logbook Transaction is not saved. Kindly save the transaction manually by navigating to the Logbook.");
                    close(modal, false);
                    return;
                  }
                  await deleteData(jobId, activityId);
                  close(modal, true);
                } catch (error) {
                  console.error("Restore transaction failed:", error);
                  fail("Failed to restore transaction.");
                  close(modal, false);
                }
              }}
            >
              Restore
            </Button>
          </div>,
        ],
      });
    });
  } catch (error) {
    console.error("Error while validating unsaved transaction:", error);
    fail("Unable to verify unsaved transaction.");
    return false;
  }
}
