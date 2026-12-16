import { Icon } from "../Icon";
import css from "./ListRow.module.css";

export function DeleteButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button type="button" className={css.remove} aria-label="削除" title={title} onClick={onClick}>
      <Icon name="delete" size={16} />
    </button>
  );
}
