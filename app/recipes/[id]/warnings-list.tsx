import type { Warning } from "../../../lib/recipe/warnings";

export const WARNINGS_TITLE = "Worth a second look";

export function WarningsList({ warnings, className, titleClassName }: { warnings: Warning[]; className?: string; titleClassName?: string }) {
  if (warnings.length === 0) return null;
  return (
    <div className={className} data-testid="warnings">
      <p className={titleClassName}>{WARNINGS_TITLE}</p>
      <ul>
        {warnings.map((warning) => (
          <li key={warning.id}>{warning.text}</li>
        ))}
      </ul>
    </div>
  );
}
