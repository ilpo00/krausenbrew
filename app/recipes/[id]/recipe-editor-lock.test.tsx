import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { createDocLock, isWritable } from "../../../lib/outbox/doc-lock";
import { fakeChannels, fakeLocks, settle } from "../../../lib/outbox/doc-lock.fakes";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { createEditGate } from "./edit-gate";
import { LockNotice, ReadOnlyFrame, lockMessage } from "./lock-notice";
import { TEXT } from "./messages";
import { BatchSection } from "./batch-section";
import { RecipeView, type Actions } from "./recipe-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const NOOP: Actions = {
  edit: () => undefined,
  mash: { add: () => undefined, remove: () => undefined, move: () => undefined },
  misc: { add: () => undefined, remove: () => undefined },
  fermentation: { add: () => undefined, remove: () => undefined, move: () => undefined },
  openAdd: () => undefined,
  closeAdd: () => undefined,
  pick: () => undefined,
  remove: () => undefined,
  move: () => undefined,
  openSubstitute: () => undefined,
  closeSubstitute: () => undefined,
  substitute: () => undefined,
  openPackFit: () => undefined,
  closePackFit: () => undefined,
  fitPack: () => undefined,
  openFitTarget: () => undefined,
  closeFitTarget: () => undefined,
  applyFitTarget: () => undefined,
  scaled: () => undefined,
};

const renamed = (name: string) => (current: RecipeBody) => ({ ...current, name });

function frame(writable: boolean) {
  const body = newRecipeBody("Pale ale");
  return renderToStaticMarkup(
    <>
      {!writable && <LockNotice progress="idle" hasRecipe onTakeOver={() => undefined} />}
      <ReadOnlyFrame writable={writable}>
        <RecipeView
          body={body}
          styleOptions={[]}
          equipment={[{ id: "e1", name: "Brew Monk 30 L", body: PRESET }]}
          waterProfiles={[]}
          ingredients={[]}
          numbers={computeNumbers(body, PRESET)}
          adding={null}
          substituting={null}
          fitting={null} targeting={false}
          actions={NOOP}
        />
      </ReadOnlyFrame>
      <BatchSection canBrew readOnly={!writable} batches={[]} run={{ busy: false, problem: null, start: async () => null, clear: () => undefined }} />
    </>,
  );
}

let rid = "r0";
let counter = 0;
beforeEach(() => {
  rid = `r${++counter}`;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("read-only editor", () => {
  it("shows the hand-over text, disables the inputs and the Brew this button with a reason", () => {
    const html = frame(false);
    expect(html).toContain("Open in another tab: edit here instead");
    expect(html).toContain('role="status"');
    expect(html).toMatch(/<fieldset disabled=""[^>]*>[\s\S]*<input/);
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*aria-describedby="brew-reason"/);
    expect(html).toContain(TEXT.brewReadOnly);
  });

  it("shows no notice and no disabled fieldset when writable", () => {
    const html = frame(true);
    expect(html).not.toContain("Open in another tab");
    expect(html).not.toContain("<fieldset disabled");
    expect(html).not.toContain("brew-reason");
  });

  it("is writable only when the lock is held or unsupported", () => {
    expect(["acquiring", "held", "blocked", "unsupported"].map((state) => isWritable(state as never))).toEqual([false, true, false, true]);
  });

  it("renders editable with no notice when navigator.locks is missing", () => {
    vi.stubGlobal("navigator", {});
    const lock = createDocLock("recipe", rid);
    expect(lock.state()).toBe("unsupported");
    const html = frame(isWritable(lock.state()));
    expect(html).not.toContain("Open in another tab");
    expect(html).not.toContain("<fieldset disabled");
  });

  it("asks the lock for a hand-over when the control is used", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const yielded = vi.fn(async () => undefined);
    const holder = createDocLock("recipe", rid, { locks, createChannel, onYield: yielded });
    const requester = createDocLock("recipe", rid, { locks, createChannel });
    await settle();
    const notice = LockNotice({ progress: "idle", hasRecipe: true, onTakeOver: () => requester.requestHandover() });
    const button = (notice.props.children as { type: string; props: { onClick: () => void } }[]).find((child) => child.type === "button")!;
    button.props.onClick();
    await settle();
    expect(yielded).toHaveBeenCalledTimes(1);
    expect(holder.state()).toBe("blocked");
    expect(requester.state()).toBe("held");
  });
});

describe("hand-over never loses an edit", () => {
  it("commits the staged edit and releases the outbox document before the lock goes to the requester", async () => {
    const calls: string[] = [];
    const gate = createEditGate();
    gate.bind({
      commit: async (next) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        calls.push(`commit:${next.name}`);
      },
      release: async () => {
        calls.push("release");
        return true;
      },
    });
    gate.open(newRecipeBody("Pale ale"));
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("recipe", rid, { locks, createChannel, onYield: () => gate.yieldEdits() });
    holder.subscribe((state) => state === "blocked" && gate.lock());
    const requester = createDocLock("recipe", rid, { locks, createChannel });
    requester.subscribe((state) => calls.push(`requester:${state}`));
    await settle();

    expect(gate.edit(renamed("Typed just now"), "stage")).not.toBeNull();
    expect(gate.hasPending()).toBe(true);
    requester.requestHandover();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();

    expect(calls.filter((call) => call !== "requester:blocked")).toEqual(["commit:Typed just now", "release", "requester:held"]);
    expect(gate.hasPending()).toBe(false);
  });

  it("ignores edits after the tab became read-only and never calls commit", async () => {
    const commit = vi.fn(async () => undefined);
    const gate = createEditGate();
    gate.bind({ commit, release: async () => true });
    gate.open(newRecipeBody("Pale ale"));
    gate.lock();
    expect(gate.edit(renamed("Nope"), "now")).toBeNull();
    expect(gate.edit(renamed("Nope"), "stage")).toBeNull();
    await gate.flush();
    expect(commit).not.toHaveBeenCalled();
    expect(gate.body()?.name).toBe("Pale ale");
  });

  it("never commits for a tab that was blocked from the start", async () => {
    const commit = vi.fn(async () => undefined);
    const gate = createEditGate();
    gate.bind({ commit, release: async () => true });
    expect(gate.edit(renamed("Nope"), "now")).toBeNull();
    await gate.flush();
    expect(commit).not.toHaveBeenCalled();
  });
});

describe("read-only copy", () => {
  it("warns that the other tab's changes may not show here", () => {
    expect(lockMessage("idle", true)).toContain("may not show here until you take over");
  });

  it("does not promise a recipe when there is no server row", () => {
    expect(lockMessage("idle", false)).toBe("This recipe is open in another tab. Take over to see it here.");
    expect(lockMessage("idle", false)).not.toContain("read it");
  });

  it("says to close the other tab only once it shows Saved, keeping the control", () => {
    expect(lockMessage("asking", true)).toBe("Asking the other tab to hand over…");
    const html = renderToStaticMarkup(<LockNotice progress="slow" hasRecipe onTakeOver={() => undefined} />);
    expect(html).toContain("If it shows Saved, close it and this tab will switch to editing.");
    expect(html).toContain("keep it open so its change isn&#x27;t lost");
    expect(html).not.toContain("isn&#x27;t answering");
    expect(html).toContain("Open in another tab: edit here instead");
    expect(html).not.toContain("disabled");
  });
});

describe("a holder that keeps its unsaved change", () => {
  it("does not tell the waiting tab to close it", () => {
    const refused = lockMessage("refused", true);
    expect(refused).toBe("The other tab has a change it hasn't saved yet. Keep it open, and try again once it shows Saved.");
    expect(refused).not.toMatch(/isn't answering|Close it/);
    const html = renderToStaticMarkup(<LockNotice progress="refused" hasRecipe onTakeOver={() => undefined} />);
    expect(html).toContain("Open in another tab: edit here instead");
  });

  it("is signalled to the requester by the real controller when the gate keeps the lock", async () => {
    const gate = createEditGate();
    gate.bind({ commit: async () => undefined, release: async () => false });
    gate.open(newRecipeBody("Pale ale"));
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    createDocLock("recipe", rid, { locks, createChannel, onYield: () => gate.yieldEdits() });
    const requester = createDocLock("recipe", rid, { locks, createChannel });
    const refused = vi.fn();
    requester.onRefused(refused);
    await settle();
    requester.requestHandover();
    await settle();
    expect(refused).toHaveBeenCalledTimes(1);
  });
});

describe("closing the editor never loses a staged edit", () => {
  it("commits and releases the outbox document before the lock goes to a waiting tab", async () => {
    const calls: string[] = [];
    const gate = createEditGate();
    gate.bind({
      commit: async (next) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        calls.push(`commit:${next.name}`);
      },
      release: async () => {
        calls.push("release");
        return true;
      },
    });
    gate.open(newRecipeBody("Pale ale"));
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("recipe", rid, { locks, createChannel, onYield: () => gate.yieldEdits() });
    const waiting = createDocLock("recipe", rid, { locks, createChannel });
    waiting.subscribe((state) => calls.push(`waiting:${state}`));
    await settle();
    gate.edit(renamed("Typed then navigated away"), "stage");
    holder.release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(calls.filter((call) => call !== "waiting:blocked")).toEqual(["commit:Typed then navigated away", "release", "waiting:held"]);
  });

  it("keeps the lock and stays editable when the document can't be released safely", async () => {
    const gate = createEditGate();
    gate.bind({ commit: async () => undefined, release: async () => false });
    gate.open(newRecipeBody("Pale ale"));
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("recipe", rid, { locks, createChannel, onYield: () => gate.yieldEdits() });
    holder.subscribe((state) => state === "blocked" && gate.lock());
    const requester = createDocLock("recipe", rid, { locks, createChannel });
    await settle();
    requester.requestHandover();
    await settle();
    expect(holder.state()).toBe("held");
    expect(requester.state()).toBe("blocked");
    expect(gate.writable()).toBe(true);
    expect(gate.edit(renamed("Still mine"), "now")).not.toBeNull();
  });
});
