import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LOCK_TEXT, LockNotice, ReadOnlyFrame, lockMessage } from "./lock-notice";

describe("batch lock notice", () => {
  it("renders a status notice with the take-over control", () => {
    const html = renderToStaticMarkup(<LockNotice progress="idle" hasBatch onTakeOver={() => undefined} />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Open in another tab: edit here instead");
    expect(html).toContain("This batch is open for editing in another tab");
  });

  it("does not promise a batch when there is no server row", () => {
    expect(lockMessage("idle", false)).toBe(LOCK_TEXT.noBatch);
  });

  it("words asking, slow and refused, and keeps the control usable once slow or refused", () => {
    expect(lockMessage("asking", true)).toBe(LOCK_TEXT.asking);
    expect(lockMessage("slow", true)).toBe(LOCK_TEXT.slow);
    expect(lockMessage("refused", true)).toBe(LOCK_TEXT.refused);
    for (const progress of ["asking", "slow", "refused"] as const) {
      const html = renderToStaticMarkup(<LockNotice progress={progress} hasBatch onTakeOver={() => undefined} />);
      expect(html).toContain("Open in another tab: edit here instead");
    }
    expect(renderToStaticMarkup(<LockNotice progress="asking" hasBatch onTakeOver={() => undefined} />)).toContain('aria-disabled="true"');
    expect(renderToStaticMarkup(<LockNotice progress="slow" hasBatch onTakeOver={() => undefined} />)).not.toContain("aria-disabled");
  });

  it("disables everything inside the frame only when not writable", () => {
    expect(renderToStaticMarkup(<ReadOnlyFrame writable={false}><input /></ReadOnlyFrame>)).toMatch(/<fieldset disabled=""[^>]*><input/);
    expect(renderToStaticMarkup(<ReadOnlyFrame writable><input /></ReadOnlyFrame>)).not.toContain("disabled");
  });
});
