import * as React from "react";

interface PageHeroProps {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  align?: "left" | "center";
  className?: string;
}

export function PageHero({
  eyebrow,
  title,
  description,
  action,
  align = "left",
  className = "",
}: PageHeroProps) {
  const isCenter = align === "center";

  return (
    <header
      className={`pb-2 sm:pb-4 ${className}`.trim()}
    >
      <div
        className={
          isCenter
            ? "max-w-2xl mx-auto text-center"
            : "flex flex-col md:flex-row md:items-end justify-between gap-6"
        }
      >
        <div className={isCenter ? "" : "max-w-2xl"}>
          {eyebrow ? (
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent mb-2.5">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold text-primary tracking-tight leading-[1.12]">
            {title}
          </h1>
          {description ? (
            <p className="mt-3.5 text-sm sm:text-base text-subtle leading-relaxed">
              {description}
            </p>
          ) : null}
        </div>
        {action && !isCenter ? <div className="shrink-0">{action}</div> : null}
      </div>
      {action && isCenter ? (
        <div className="mt-6 flex justify-center">{action}</div>
      ) : null}
    </header>
  );
}
