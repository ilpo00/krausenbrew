import { STATUS_LABELS, type BatchBody, type OpenStatus } from "../../../lib/batch/body";
import { archiveBatch, finishBatch, reopenBatch, restoreBatch, setOpenStatus } from "../../../lib/batch/status";
import { TEXT } from "./messages";

export type StatusActions = {
  setStatus: (status: OpenStatus) => void;
  finish: () => void;
  reopen: () => void;
  archive: () => void;
  restore: () => void;
};

type Edit = (update: (current: BatchBody) => BatchBody, mode: "now" | "stage") => void;

export function statusActions(edit: Edit, requestFocus: (id: string) => void, announce: (text: string) => void): StatusActions {
  const replaced = (text: string, update: (current: BatchBody) => BatchBody) => {
    requestFocus("batch-heading");
    announce(text);
    edit(update, "now");
  };
  return {
    setStatus: (status) => {
      announce(TEXT.statusSet(STATUS_LABELS[status]));
      edit((current) => setOpenStatus(current, status), "now");
    },
    finish: () => replaced(TEXT.finished, finishBatch),
    reopen: () => replaced(TEXT.reopened, reopenBatch),
    archive: () => replaced(TEXT.archived, archiveBatch),
    restore: () => replaced(TEXT.restored, restoreBatch),
  };
}
