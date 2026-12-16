import type { ReactNode } from "react";
import { Icon, type IconName } from "../Icon";
import { DeleteButton } from "./DeleteButton";
import css from "./ListRow.module.css";

interface ListRowProps {
  icon: IconName;
  label: string;
  subtitle?: string;
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
  deleteTitle: string;
  onDelete: () => void;
  children?: ReactNode;
}

export function ListRow({
  icon,
  label,
  subtitle,
  current,
  disabled,
  onClick,
  deleteTitle,
  onDelete,
  children,
}: ListRowProps) {
  return (
    <div className={css.row}>
      <button
        type="button"
        className={css.item}
        title={subtitle || label}
        aria-current={current}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon name={icon} />
        <span>
          {label}
          {subtitle && <small>{subtitle}</small>}
        </span>
      </button>
      {children}
      <DeleteButton title={deleteTitle} onClick={onDelete} />
    </div>
  );
}
