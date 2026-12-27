import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newRecipeBody } from "../../../lib/recipe/body";
import { startGoogle } from "../../sign-in/sign-in-methods";
import { createEditGate } from "./edit-gate";
import { TEXT, statusView } from "./messages";
import { ReauthDialog, ReauthDialogView, createAccountCheck, handleDialogKey, trapTarget } from "./reauth-dialog";
import { SaveStatus } from "./save-status";

const unescape = (html: string) => html.replaceAll("&#x27;", "'");
const noop = () => {};
const dialog = () =>
  unescape(
    renderToStaticMarkup(
      <ReauthDialog ownerId="owner" opener={null} fallback={() => null} flush={async () => {}} onDismiss={noop} />,
    ),
  );

afterEach(() => vi.unstubAllEnvs());

describe("re-auth dialog markup", () => {
  it("is a labelled modal with both sign-in methods, Close and the Google line", () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_SIGN_IN", "1");
    const html = dialog();
    expect(html).toMatch(/<dialog[^>]*role="dialog"[^>]*aria-modal="true"/);
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(html).toContain(`<h2 id="${labelledBy}"`);
    expect(html).toContain(TEXT.reauthTitle);
    expect(html).toContain(TEXT.reauthSaved);
    expect(html).toContain(">Continue with Google</button>");
    expect(html).toMatch(/<label[^>]*for="email"[^>]*>Email<\/label>/);
    expect(html).toContain(">Email me a code</button>");
    expect(html).toContain(`>${TEXT.reauthClose}</button>`);
    expect(html).toContain(TEXT.reauthGoogle);
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('role="alert"');
  });

  it("offers only Google unless NEXT_PUBLIC_EMAIL_SIGN_IN is 1", () => {
    for (const value of [undefined, "", "0", "true"]) {
      vi.stubEnv("NEXT_PUBLIC_EMAIL_SIGN_IN", value);
      const html = dialog();
      expect(html).toContain(">Continue with Google</button>");
      expect(html).not.toContain("<input");
      expect(html).not.toContain("Email me a code");
      expect(html).not.toContain(">or</p>");
    }
  });

  it("leaves the header showing the auth text with a button in place of the link", () => {
    const view = statusView({ status: "auth-required", reason: null, localStoreFailed: false });
    const header = renderToStaticMarkup(<SaveStatus view={view} localStoreFailed={false} onSignIn={noop} />);
    expect(header.replace(/<[^>]+>/g, "")).toBe("Saved on this computer. Sign in to sync");
    expect(header).toContain(`<button type="button"`);
    expect(header).not.toContain("href=");
    expect(header + dialog()).not.toContain('href="/sign-in"');
    expect((header + dialog()).match(/role="status"/g)).toHaveLength(1);
  });
});

function items(...disabled: boolean[]) {
  const focused: number[] = [];
  const list = disabled.map((value, index) => ({ disabled: value, focus: () => void focused.push(index) }));
  return { list, focused };
}

function press(key: string, shiftKey: boolean, list: ReturnType<typeof items>["list"], active: unknown) {
  const log = { prevented: false, dismissed: false };
  handleDialogKey({ key, shiftKey, preventDefault: () => (log.prevented = true) }, list, active, () => (log.dismissed = true));
  return log;
}

describe("re-auth dialog keys", () => {
  it("wraps Tab from the last control to the first and back, skipping disabled ones", () => {
    const { list, focused } = items(true, false, false, false, true);
    expect(press("Tab", false, list, list[3]).prevented).toBe(true);
    expect(press("Tab", true, list, list[1]).prevented).toBe(true);
    expect(focused).toEqual([1, 3]);
    expect(press("Tab", false, list, list[2]).prevented).toBe(false);
    expect(press("Tab", true, list, list[2]).prevented).toBe(false);
  });

  it("brings focus from outside the list back in", () => {
    const { list } = items(false, false);
    expect(trapTarget(list, {}, false)).toBe(list[0]);
    expect(trapTarget(list, null, true)).toBe(list[1]);
  });

  it("dismisses on Escape", () => {
    const log = press("Escape", false, items(false).list, null);
    expect(log).toEqual({ prevented: true, dismissed: true });
  });
});

describe("re-auth dialog account check", () => {
  function check(userId: string | null) {
    let other = false;
    const result = createAccountCheck("owner", (value) => (other = value)).verified(userId);
    const html = unescape(
      renderToStaticMarkup(
        <ReauthDialogView otherAccount={other} flush={async () => {}} onVerified={() => "leave"} onDismiss={noop} />,
      ),
    );
    return { result, html };
  }

  it("explains a different account and offers the email step again", () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_SIGN_IN", "1");
    const { result, html } = check("someone-else");
    expect(result).toBe("restart");
    expect(html).toMatch(new RegExp(`<p role="alert"[^>]*>${TEXT.reauthOtherAccount}</p>`));
    expect(html).toMatch(/<input id="email"(?![^>]*disabled)/);
    expect(html).toContain(">Email me a code</button>");
  });

  it("says nothing for the owner or without a session", () => {
    for (const userId of ["owner", null]) {
      const { result, html } = check(userId);
      expect(result).toBe("leave");
      expect(html).not.toContain(TEXT.reauthOtherAccount);
    }
  });
});

describe("Google from the dialog", () => {
  it("commits the staged edit before leaving for Google", async () => {
    const order: string[] = [];
    let redirectTo = "";
    let cookie = "";
    const gate = createEditGate();
    gate.bind({
      commit: async (body) => {
        await Promise.resolve();
        order.push(`commit ${body.name}`);
      },
      release: async () => true,
    });
    gate.open(newRecipeBody("Ale"));
    gate.edit((body) => ({ ...body, name: "Staged ale" }), "stage");
    await startGoogle(
      {
        auth: {
          signInWithOAuth: async (credentials) => {
            order.push("oauth");
            redirectTo = credentials.options.redirectTo;
            return { error: null };
          },
        },
      },
      "https://brew.example",
      {
        beforeRedirect: () => gate.flush(),
        writeCookie: (value) => {
          order.push("cookie");
          cookie = value;
        },
      },
    );
    expect(order).toEqual(["commit Staged ale", "cookie", "oauth"]);
    expect(cookie).toBe("kb_next=%2Frecipes; Path=/auth/callback; Max-Age=600; SameSite=Lax; Secure");
    expect(redirectTo).toBe("https://brew.example/auth/callback");
  });
});
