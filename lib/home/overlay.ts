export function localIsNewer(serverVersion: number, local: { baseVersion: number; dirty: boolean }): boolean {
  return local.baseVersion > serverVersion || (local.baseVersion === serverVersion && local.dirty);
}
