import type { ReactNode } from "react";

interface SettingsSectionProps {
  title?: string;
  className?: string;
  children: ReactNode;
}

export function SettingsSection({ title, className, children }: SettingsSectionProps) {
  return (
    <section>
      {title && <h3>{title}</h3>}
      <div className={className ? `group ${className}` : "group"}>{children}</div>
    </section>
  );
}
