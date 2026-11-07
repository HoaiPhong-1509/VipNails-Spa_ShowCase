import * as React from "react";

interface AdminPageHeaderProps {
  badge?: string;
  title: string;
  children?: React.ReactNode;
}

export function AdminPageHeader({
  badge = "Admin Portal",
  title,
  children,
}: AdminPageHeaderProps) {
  return (
    <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-muted">
          {badge}
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold font-sans text-primary tracking-tight mt-0.5">
          {title}
        </h1>
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {children}
        </div>
      )}
    </div>
  );
}
