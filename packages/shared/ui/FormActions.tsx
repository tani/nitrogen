import type { ReactNode } from "react";
import css from "./Settings.module.css";

interface FormActionsProps {
  status: string;
  children: ReactNode;
}

export function FormActions({ status, children }: FormActionsProps) {
  return (
    <div className={css.actions}>
      <span role="status">{status}</span>
      {children}
    </div>
  );
}
