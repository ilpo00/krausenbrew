import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REQUEST_TIMEOUT_MS } from "../../../lib/outbox/outbox";
import { deleteRecipe, listBatchIds } from "../../../lib/recipe/delete";
import { DELETE_BUTTON_ID, DeleteDialogView, DeleteRecipeButton, openModal } from "./delete-dialog";
import { OPENING, createDeleteFlow, type DeleteDeps, type DeleteState } from "./delete-flow";

const unescape = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
const noop = () => {};

type Element = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function elements(node: ReactNode, type: string): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => elements(child, type));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [...(element.type === type ? [element] : []), ...elements(element.props.children, type)];
}

const click = (element: Element) => (element.props.onClick as () => void)();

const view = (state: DeleteState, name = "Pale ale") =>
  unescape(
    renderToStaticMarkup(
      <DeleteDialogView name={name} state={state} onCancel={noop} onConfirm={noop} onRecount={noop} />,
    ),
  );

const ids = (count: number) => Array.from({ length: count }, (_, index) => `batch-${index}`);

function button(html: string, label: string): string {
  const match = html.match(new RegExp(`<button[^>]*>${label}</button>`));
  return match?.[0] ?? "";
}

function flow(overrides: Partial<DeleteDeps> = {}) {
  const log: string[] = [];
  let state = OPENING;
  const deps: DeleteDeps = {
    listBatches: async () => ids(2),
    prepare: async () => void log.push("prepare"),
    remove: async () => {
      log.push("delete");
      return true;
    },
    discard: async (batchIds) => {
      await Promise.resolve();
      log.push(`discard ${batchIds.join(",")}`);
    },
    leave: () => void log.push("leave"),
    close: () => void log.push("close"),
    ...overrides,
  };
  const controller = createDeleteFlow(deps, (next) => (state = next));
  const parts = () => {
    const tree = DeleteDialogView({
      name: "Pale ale",
      state,
      onCancel: controller.dismiss,
      onConfirm: () => void controller.confirm(),
      onRecount: () => void controller.count(),
    }) as Element;
    const [cancel, confirm] = elements(tree, "button");
    return { dialog: tree, cancel, confirm };
  };
  return { controller, log, parts, state: () => state, html: () => view(state) };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("delete dialog markup", () => {
  it("is a labelled modal that names the recipe and warns about its batches, readings and notes", () => {
    const html = view({ batches: ids(1), step: "idle" }, "Midsummer saison");
    expect(html).toMatch(/<dialog[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="delete-title"/);
    expect(html).toContain("Delete “Midsummer saison”?</h2>");
    expect(html).toContain("batches (brewing records, including readings and notes) are removed too");
    expect(html).toContain("This cannot be undone.");
    expect(html).not.toMatch(/can be undone|restore|recover/i);
    expect(button(html, "Cancel")).not.toBe("");
    expect(button(html, "Delete")).toMatch(/class="[^"]*danger/);
    expect(button(html, "Cancel")).not.toMatch(/danger/);
  });

  it.each([
    [0, "This recipe has no batches."],
    [1, "This recipe has 1 batch."],
    [3, "This recipe has 3 batches."],
  ])("says how many batches go: %i", (count, text) => {
    const html = view({ batches: ids(count), step: "idle" });
    expect(html).toContain(text);
    expect(button(html, "Delete")).not.toContain("aria-disabled");
    expect(html).not.toContain('role="alert"');
  });

  it("shows progress and blocks both buttons while deleting", () => {
    const html = view({ batches: ids(2), step: "deleting" });
    expect(html).toContain("Deleting…");
    expect(button(html, "Cancel")).toContain('aria-disabled="true"');
    expect(button(html, "Delete")).toContain('aria-disabled="true"');
  });
});

describe("focus and dismissal", () => {
  it("opens as a modal and then puts focus on Cancel", () => {
    const log: string[] = [];
    openModal({ open: false, showModal: () => void log.push("showModal") }, { focus: () => void log.push("focus cancel") });
    expect(log).toEqual(["showModal", "focus cancel"]);
  });

  it("dismisses with Cancel, Escape and the native cancel event without deleting or touching the outbox", async () => {
    vi.stubGlobal("document", { activeElement: null });
    const dismissals = [
      (parts: ReturnType<ReturnType<typeof flow>["parts"]>) => click(parts.cancel),
      (parts: ReturnType<ReturnType<typeof flow>["parts"]>) =>
        (parts.dialog.props.onKeyDown as (event: unknown) => void)({
          key: "Escape",
          shiftKey: false,
          preventDefault: noop,
          currentTarget: { querySelectorAll: () => [] },
        }),
      (parts: ReturnType<ReturnType<typeof flow>["parts"]>) =>
        (parts.dialog.props.onCancel as (event: unknown) => void)({ preventDefault: noop }),
    ];
    for (const dismiss of dismissals) {
      const { controller, log, parts } = flow();
      await controller.count();
      expect(elements(parts().dialog, "button")[0].props.children).toBe("Cancel");
      dismiss(parts());
      await settle();
      expect(log).toEqual(["close"]);
    }
  });

  it("makes Confirm unavailable while the count is loading", async () => {
    const { controller, log, parts, html } = flow({ listBatches: () => new Promise(() => {}) });
    void controller.count();
    expect(html()).toContain("Counting its batches…");
    expect(button(html(), "Delete")).toContain('aria-disabled="true"');
    expect(button(html(), "Cancel")).not.toContain("aria-disabled");
    click(parts().confirm);
    await settle();
    expect(log).toEqual([]);
  });

  it("offers Retry and Cancel when the count fails, and Retry counts again without deleting", async () => {
    let attempts = 0;
    const { controller, log, parts, html } = flow({ listBatches: async () => (++attempts === 1 ? null : ids(1)) });
    await controller.count();
    expect(html()).toMatch(/<p role="alert"[^>]*>Couldn't count this recipe's batches/);
    expect(button(html(), "Delete")).toBe("");
    expect(button(html(), "Cancel")).not.toBe("");
    await controller.confirm();
    click(parts().confirm);
    await settle();
    expect(attempts).toBe(2);
    expect(html()).toContain("This recipe has 1 batch.");
    expect(html()).not.toContain('role="alert"');
    expect(log).toEqual([]);
  });

  it("moves focus to Cancel before counting again", () => {
    const log: string[] = [];
    const tree = DeleteDialogView({
      name: "Pale ale",
      state: { batches: "failed", step: "idle" },
      cancelRef: { current: { focus: () => void log.push("focus cancel") } as HTMLButtonElement },
      onCancel: noop,
      onConfirm: () => void log.push("confirm"),
      onRecount: () => void log.push("recount"),
    }) as Element;
    click(elements(tree, "button")[1]);
    expect(log).toEqual(["focus cancel", "recount"]);
  });

  it("does not come back when a count arrives after it was dismissed", async () => {
    let finish: (batches: string[]) => void = noop;
    const { controller, state, log } = flow({ listBatches: () => new Promise((resolve) => (finish = resolve)) });
    const counting = controller.count();
    controller.dismiss();
    finish(ids(1));
    await counting;
    expect(state()).toEqual(OPENING);
    expect(log).toEqual(["close"]);
  });

  it("reopens a dialog the browser closed mid-delete and dismisses one closed while idle", () => {
    for (const [step, expected] of [
      ["deleting", ["showModal"]],
      ["idle", ["cancel"]],
    ] as const) {
      const log: string[] = [];
      const tree = DeleteDialogView({
        name: "Pale ale",
        state: { batches: [], step },
        onCancel: () => void log.push("cancel"),
        onConfirm: noop,
        onRecount: noop,
      }) as Element;
      (tree.props.onClose as (event: unknown) => void)({
        currentTarget: { open: false, showModal: () => void log.push("showModal") },
      });
      expect(log).toEqual(expected);
    }
  });
});

type RpcResult = { data: unknown; error: { message: string } | null; status: number };

function client(results: Array<RpcResult | "hang" | "throw">) {
  const calls: unknown[] = [];
  const signals: AbortSignal[] = [];
  const supabase = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push([name, args]);
        signals.push(signal);
        const result = results[Math.min(calls.length, results.length) - 1];
        if (result === "hang") return new Promise<RpcResult>(() => {});
        if (result === "throw") return Promise.reject(new TypeError("Failed to fetch"));
        return Promise.resolve(result);
      },
    }),
  } as unknown as SupabaseClient;
  return { supabase, calls, signals };
}

const OK: RpcResult = { data: { status: "ok", batches: 2 }, error: null, status: 200 };

const FAILURES: Array<[string, RpcResult | "hang" | "throw"]> = [
  ["a network error", { data: null, error: { message: "TypeError: Failed to fetch" }, status: 0 }],
  ["a thrown request", "throw"],
  ["a timeout", "hang"],
  ["an auth error", { data: null, error: { message: "permission denied for function delete_recipe" }, status: 401 }],
  ["a server error", { data: null, error: { message: "boom" }, status: 500 }],
  ["a rejected answer", { data: { status: "rejected", reason: "not_found" }, error: null, status: 200 }],
];

describe("confirming", () => {
  it.each(FAILURES)("after %s nothing is discarded, nothing navigates and Retry deletes again", async (_label, failure) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { supabase, calls, signals } = client([failure, OK]);
    const { controller, log, parts, html } = flow({ remove: () => deleteRecipe(supabase, "recipe-1") });
    await controller.count();
    const confirming = controller.confirm();
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await confirming;
    expect(signals[0].aborted).toBe(failure === "hang");
    expect(log).toEqual(["prepare"]);
    expect(html()).toMatch(/<p role="alert"[^>]*>Couldn't delete this recipe\. Check your connection and that you're signed in\./);
    expect(html().match(/role="alert"/g)).toHaveLength(1);
    expect(button(html(), "Retry")).not.toContain("aria-disabled");
    expect(button(html(), "Cancel")).not.toContain("aria-disabled");

    click(parts().confirm);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual([
      ["delete_recipe", { p_id: "recipe-1" }],
      ["delete_recipe", { p_id: "recipe-1" }],
    ]);
    expect(log).toEqual(["prepare", "prepare", "discard batch-0,batch-1", "leave"]);
  });

  it("can be cancelled after a failure", async () => {
    const { controller, log } = flow({ remove: async () => false });
    await controller.count();
    await controller.confirm();
    controller.dismiss();
    expect(log).toEqual(["prepare", "close"]);
  });

  it("sends first, deletes, discards, then leaves", async () => {
    const { controller, log } = flow();
    await controller.count();
    await controller.confirm();
    expect(log).toEqual(["prepare", "delete", "discard batch-0,batch-1", "leave"]);
  });

  it("calls delete once and ignores Cancel and Escape while the call is in flight", async () => {
    let finish: (ok: boolean) => void = noop;
    const remove = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const { controller, log, parts, state } = flow({ remove });
    await controller.count();
    click(parts().confirm);
    click(parts().confirm);
    await settle();
    click(parts().confirm);
    click(parts().cancel);
    controller.dismiss();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(state().step).toBe("deleting");
    expect(log).toEqual(["prepare"]);
    finish(true);
    await settle();
    expect(log).toEqual(["prepare", "discard batch-0,batch-1", "leave"]);
    click(parts().confirm);
    await settle();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("closes when the tab loses the lock while idle", async () => {
    const { controller, log } = flow();
    await controller.count();
    controller.lost();
    await controller.confirm();
    expect(log).toEqual(["close"]);
  });

  it("does not send the delete when the lock is lost while edits are still being sent", async () => {
    let finish: () => void = noop;
    const { controller, log } = flow({ prepare: () => new Promise<void>((resolve) => (finish = resolve)) });
    await controller.count();
    const confirming = controller.confirm();
    controller.lost();
    expect(log).toEqual([]);
    finish();
    await confirming;
    expect(log).toEqual(["close"]);
  });

  it("finishes a delete already sent when the lock is lost, and closes if that one fails", async () => {
    for (const [ok, expected] of [
      [true, ["prepare", "discard batch-0,batch-1", "leave"]],
      [false, ["prepare", "close"]],
    ] as const) {
      let finish: (ok: boolean) => void = noop;
      const { controller, log } = flow({ remove: () => new Promise<boolean>((resolve) => (finish = resolve)) });
      await controller.count();
      const confirming = controller.confirm();
      await settle();
      controller.lost();
      expect(log).toEqual(["prepare"]);
      finish(ok);
      await confirming;
      expect(log).toEqual(expected);
    }
  });
});

describe("batch count from the server", () => {
  const query = (result: unknown) => {
    const filters: unknown[] = [];
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => (filters.push([column, value]), builder),
      is: (column: string, value: unknown) => (filters.push([column, value]), builder),
      order: () => (result === "hang" ? new Promise(() => {}) : Promise.resolve(result)),
    };
    return { supabase: { from: () => builder } as unknown as SupabaseClient, filters };
  };

  it("lists the live batches of this recipe", async () => {
    const { supabase, filters } = query({ data: [{ id: "b1" }, { id: "b2" }], error: null });
    expect(await listBatchIds(supabase, "recipe-1")).toEqual(["b1", "b2"]);
    expect(filters).toEqual([
      ["recipe_id", "recipe-1"],
      ["deleted_at", null],
    ]);
  });

  it("is unknown on an error or a request that never answers", async () => {
    expect(await listBatchIds(query({ data: null, error: { message: "no" } }).supabase, "recipe-1")).toBeNull();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const listing = listBatchIds(query("hang").supabase, "recipe-1");
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(await listing).toBeNull();
  });
});

describe("Delete recipe button", () => {
  const render = (readOnly: boolean) => unescape(renderToStaticMarkup(<DeleteRecipeButton readOnly={readOnly} onOpen={noop} />));
  const press = (readOnly: boolean) => {
    const onOpen = vi.fn();
    click(elements(DeleteRecipeButton({ readOnly, onOpen }), "button")[0]);
    return onOpen.mock.calls.length;
  };

  it("is unavailable with a visible reason in a read-only tab and does not open the dialog", () => {
    const html = render(true);
    expect(html).toMatch(new RegExp(`<button id="${DELETE_BUTTON_ID}"[^>]*aria-disabled="true"[^>]*aria-describedby="delete-reason"`));
    expect(html).toMatch(/<p id="delete-reason"[^>]*>Edit this recipe in this tab to delete it\.<\/p>/);
    expect(html).not.toMatch(/ disabled=""/);
    expect(press(true)).toBe(0);
  });

  it("opens the dialog in the writable tab and shows no reason", () => {
    const html = render(false);
    expect(html).toContain(">Delete recipe</button>");
    expect(html).not.toContain("aria-disabled");
    expect(html).not.toContain("delete-reason");
    expect(press(false)).toBe(1);
  });
});
