import * as React from "react";
import Link from "next/link";

type ActionLinkVariant = "brand" | "primary" | "secondary" | "outline-dark" | "outline-white";
type ActionLinkSize = "sm" | "md" | "lg";

interface ActionLinkProps
  extends Omit<React.ComponentPropsWithoutRef<typeof Link>, "href"> {
  href: string;
  children: React.ReactNode;
  variant?: ActionLinkVariant;
  size?: ActionLinkSize;
  className?: string;
}

const VARIANT_CLASSES: Record<ActionLinkVariant, string> = {
  brand:
    "bg-book text-on-book hover:bg-book-hover border border-book hover:border-book-hover shadow-xs",
  primary:
    "bg-primary text-background hover:bg-primary-hover border border-primary shadow-xs",
  secondary:
    "bg-surface text-foreground border border-border-strong hover:border-primary hover:bg-surface-subtle",
  "outline-dark":
    "bg-transparent text-background border border-background/40 hover:bg-book hover:border-book hover:text-on-book",
  "outline-white":
    "bg-transparent text-white border border-white/85 hover:bg-white/10 hover:border-white",
};

const SIZE_CLASSES: Record<ActionLinkSize, string> = {
  sm: "min-h-8 px-3.5 py-1.5 text-xs sm:text-sm rounded-none",
  md: "min-h-10 px-5 py-2.5 text-sm rounded-none",
  lg: "min-h-12 px-7 py-3 text-sm sm:text-base rounded-none",
};

export function ActionLink({
  href,
  children,
  variant = "brand",
  size = "md",
  className = "",
  ...props
}: ActionLinkProps) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap transition-colors duration-150 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...props}
    >
      {children}
    </Link>
  );
}
