import { Icon } from "@sumi/shared/Icon";
import { run, type Panel } from "@sumi/shared/model";
import css from "./Library.module.css";
export function Library({ state, launch }: Panel) {
  return (
    <>
      {!state.books.length && (
        <p>
          ページを開いて <Icon name="bookmark" /> で追加
        </p>
      )}
      {state.books.map((u, i) => (
        <div key={u} className={css.link}>
          <button onClick={() => launch(u)}>{u}</button>
          <button aria-label="削除" onClick={() => run("remove", "books", i)}>
            <Icon name="close" size={17} />
          </button>
        </div>
      ))}
    </>
  );
}
