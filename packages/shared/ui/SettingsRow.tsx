import type { ReactNode } from "react";
import css from "./Settings.module.css";

interface SettingsRowProps {
  as?: "div" | "label";
  className?: string;
  children: ReactNode;
}

export function SettingsRow({ as: Row = "div", className, children }: SettingsRowProps) {
  return <Row className={className ? `${css.row} ${className}` : css.row}>{children}</Row>;
}
