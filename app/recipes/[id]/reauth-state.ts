import type { SyncStatus } from "../../../lib/outbox/types";

export type Reauth = { open: boolean; dismissed: boolean; opener: HTMLElement | null };

export type ReauthEvent =
  | { type: "status"; status: SyncStatus; writable: boolean }
  | { type: "request"; opener: HTMLElement | null }
  | { type: "dismiss" }
  | { type: "lost" };

export const REAUTH_CLOSED: Reauth = { open: false, dismissed: false, opener: null };

const close = (state: Reauth): Reauth => (state.open ? { ...state, open: false, opener: null } : state);

export function reauthReducer(state: Reauth, event: ReauthEvent): Reauth {
  switch (event.type) {
    case "request":
      return { ...state, open: true, opener: event.opener };
    case "dismiss":
      return { open: false, dismissed: true, opener: null };
    case "lost":
      return close(state);
    case "status":
      if (!event.writable) return close(state);
      if (event.status === "auth-required") {
        return state.open || state.dismissed ? state : { ...state, open: true, opener: null };
      }
      if (event.status === "synced") return state.open || state.dismissed ? REAUTH_CLOSED : state;
      return close(state);
  }
}
