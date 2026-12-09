import type { BatchBody, OpenStatus } from "./body";

export const REOPEN_FALLBACK: OpenStatus = "fermenting";

export function setOpenStatus(body: BatchBody, status: OpenStatus): BatchBody {
  return body.status === "done" ? body : { ...body, status };
}

export function finishBatch(body: BatchBody): BatchBody {
  if (body.status === "done") return body;
  return { ...body, status: "done", finishedFrom: body.status };
}

export function reopenBatch(body: BatchBody): BatchBody {
  if (body.status !== "done") return body;
  const { finishedFrom, ...rest } = body;
  return { ...rest, status: finishedFrom ?? REOPEN_FALLBACK };
}

export function archiveBatch(body: BatchBody): BatchBody {
  return { ...body, archived: true };
}

export function restoreBatch(body: BatchBody): BatchBody {
  const rest = { ...body };
  delete rest.archived;
  return rest;
}
