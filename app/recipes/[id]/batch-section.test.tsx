import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BatchSection } from "./batch-section";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));

const IDLE = { busy: false, problem: null, start: async () => null, clear: () => undefined };

describe("BatchSection", () => {
  it("lists the batches with links and the Brew this button", () => {
    const html = renderToStaticMarkup(
      <BatchSection
        canBrew
        run={IDLE}
        batches={[
          { id: "b1", status: "planned", brewDate: "2026-12-04", createdAt: "2026-12-01T10:00:00Z" },
          { id: "b2", status: "done", brewDate: null, createdAt: "2026-11-01T10:00:00Z" },
        ]}
      />,
    );
    expect(html).toContain("Brew this");
    expect(html).toContain('href="/batches/b1"');
    expect(html).toContain("Brew date 4 Dec 2026");
    expect(html).toContain('href="/batches/b2"');
    expect(html).toContain("Started 1 Nov 2026");
    expect(html).not.toContain("Planned");
    expect(html).not.toContain("Done");
    expect(html).not.toContain("aria-disabled");
  });

  it("disables the button with a visible reason when the numbers cannot be computed", () => {
    const html = renderToStaticMarkup(<BatchSection canBrew={false} run={IDLE} batches={[]} />);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-describedby="brew-reason"');
    expect(html).toContain("Add equipment, a fermentable and a yeast to brew this.");
    expect(html).toContain("No batches yet.");
  });
});
