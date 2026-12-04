import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { createDocLock, isWritable } from "../../../lib/outbox/doc-lock";
import { fakeChannels, fakeLocks, settle } from "../../../lib/outbox/doc-lock.fakes";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { createEditGate } from "./edit-gate";
import { LockNotice, ReadOnlyFrame } from "./lock-notice";
import { TEXT } from "./messages";
import { BatchSection } from "./batch-section";
import { RecipeView, type Actions } from "./recipe-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const NOOP: Actions = {
  edit: () => undefined,
  mash: { add: () => undefined, remove: () => undefined, move: () => undefined },
  misc: { add: () => undefined, remove: () => undefined },
  openAdd: () => undefined,
  closeAdd: () => undefined,
  pick: () => undefined,
  remove: () => undefined,
  move: () => undefined,
  openSubstitute: () => undefined,
  closeSubstitute: () => undefined,
  substitute: () => undefined,
};

const renamed = (name: string) => (current: RecipeBody) => ({ ...current, name });

function frame(writable: boolean) {
  const body = newRecipeBody("Pale ale");
  return renderToStaticMarkup(
    <>
      {!writable && <LockNotice asking={false} onTakeOver={() => undefined} />}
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
          actions={NOOP}
        />
      </ReadOnlyFrame>
      <BatchSection canBrew readOnly={!writable} batches={[]} brew={async () => ({ ok: false, reason: "failed" })} />
    </>,
  );
}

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
    const lock = createDocLock("recipe", "r1");
    expect(lock.state()).toBe("unsupported");
    const html = frame(isWritable(lock.state()));
    expect(html).not.toContain("Open in another tab");
    expect(html).not.toContain("<fieldset disabled");
  });

  it("asks the lock for a hand-over when the control is used", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const yielded = vi.fn(async () => undefined);
    const holder = createDocLock("recipe", "r1", { locks, createChannel, onYield: yielded });
    const requester = createDocLock("recipe", "r1", { locks, createChannel });
    await settle();
    const notice = LockNotice({ asking: false, onTakeOver: () => requester.requestHandover() });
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
      },
    });
    gate.open(newRecipeBody("Pale ale"));
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("recipe", "r1", { locks, createChannel, onYield: () => gate.yieldEdits() });
    holder.subscribe((state) => state === "blocked" && gate.lock());
    const requester = createDocLock("recipe", "r1", { locks, createChannel });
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
    gate.bind({ commit, release: async () => undefined });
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
    gate.bind({ commit, release: async () => undefined });
    expect(gate.edit(renamed("Nope"), "now")).toBeNull();
    await gate.flush();
    expect(commit).not.toHaveBeenCalled();
  });
});
