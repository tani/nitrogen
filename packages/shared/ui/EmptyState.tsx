import { Icon, type IconName } from "../Icon";

interface EmptyStateProps {
  icon: IconName;
  title: string;
  children?: string;
}

export function EmptyState({ icon, title, children }: EmptyStateProps) {
  return (
    <div className="empty" role="status">
      <Icon name={icon} size={52} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
