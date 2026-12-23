import type { HTMLAttributes, ReactNode } from "react";
import { withCoins } from "./coins";
import { cx } from "./cx";

export type CardTone = "default" | "strong" | "subtle" | "inverse" | "tile" | "accent" | "warning";
export type CardPadding = "none" | "sm" | "md";

const TONES: Record<CardTone, string> = {
  default: "rounded-2xl border border-line bg-paper text-ink",
  strong: "rounded-2xl border border-ink bg-paper text-ink",
  subtle: "rounded-2xl border border-transparent bg-subtle text-ink",
  inverse: "rounded-2xl border border-ink bg-ink text-paper",
  // Bento tiles on the app's tinted canvas: a tonal step, no hairline.
  tile: "rounded-2xl border border-transparent bg-paper text-ink",
  // The one tile per screen that leads: black in the light theme, NIM gold in the dark one.
  accent: "rounded-2xl border border-accent bg-accent text-on-accent",
  // Something waiting on you (overdue money): warnings are dashed.
  warning: "rounded-2xl border border-dashed border-accent bg-paper text-ink",
};

const PADDING: Record<CardPadding, string> = { none: "", sm: "p-4", md: "p-6" };

/** Class names for anything that should look like a card (e.g. a link row). */
export function cardStyles({
  tone = "default",
  padding = "md",
  interactive,
  className,
}: { tone?: CardTone; padding?: CardPadding; interactive?: boolean; className?: string } = {}) {
  return cx(
    TONES[tone],
    PADDING[padding],
    interactive && "transition-[border-color,background-color] duration-150 hover:border-ink",
    className,
  );
}

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "section" | "article" | "div" | "aside";
  tone?: CardTone;
  padding?: CardPadding;
};

export function Card({ as: Tag = "section", tone, padding, className, ...rest }: CardProps) {
  return <Tag className={cardStyles({ tone, padding, className })} {...rest} />;
}

/** Title row for a card: heading, optional description, optional icon and action. */
export function CardHeader({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex items-start gap-3", className)}>
      {icon && (
        <span
          aria-hidden
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-subtle font-mono text-lg font-medium text-ink"
        >
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="text-title">{withCoins(title)}</h2>
        {description && <p className="mt-1 text-sm text-muted">{withCoins(description)}</p>}
      </div>
      {action}
    </div>
  );
}
