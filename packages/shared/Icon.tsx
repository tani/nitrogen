import translate from "@material-symbols/svg-400/rounded/translate.svg?raw";
import search from "@material-symbols/svg-400/rounded/search.svg?raw";
import eco from "@material-symbols/svg-400/rounded/eco.svg?raw";
import globe from "@material-symbols/svg-400/rounded/public.svg?raw";
import select_window from "@material-symbols/svg-400/rounded/select_window.svg?raw";
import tab_move from "@material-symbols/svg-400/rounded/tab_move.svg?raw";
import call_merge from "@material-symbols/svg-400/rounded/call_merge.svg?raw";
import recycling from "@material-symbols/svg-400/rounded/recycling.svg?raw";
import keep from "@material-symbols/svg-400/rounded/keep.svg?raw";
import lock from "@material-symbols/svg-400/rounded/lock.svg?raw";
import more_horiz from "@material-symbols/svg-400/rounded/more_horiz.svg?raw";
import s0 from "@material-symbols/svg-400/rounded/filter_vintage.svg?raw";
import s1 from "@material-symbols/svg-400/rounded/add.svg?raw";
import s2 from "@material-symbols/svg-400/rounded/bookmarks.svg?raw";
import s3 from "@material-symbols/svg-400/rounded/rss_feed.svg?raw";
import s4 from "@material-symbols/svg-400/rounded/code.svg?raw";
import s5 from "@material-symbols/svg-400/rounded/hub.svg?raw";
import s6 from "@material-symbols/svg-400/rounded/shield.svg?raw";
import s7 from "@material-symbols/svg-400/rounded/shield_lock.svg?raw";
import s8 from "@material-symbols/svg-400/rounded/arrow_back.svg?raw";
import s9 from "@material-symbols/svg-400/rounded/arrow_forward.svg?raw";
import s10 from "@material-symbols/svg-400/rounded/refresh.svg?raw";
import s11 from "@material-symbols/svg-400/rounded/bookmark.svg?raw";
import s12 from "@material-symbols/svg-400/rounded/bookmark-fill.svg?raw";
import s13 from "@material-symbols/svg-400/rounded/person.svg?raw";
import s14 from "@material-symbols/svg-400/rounded/work.svg?raw";
import s15 from "@material-symbols/svg-400/rounded/visibility_off.svg?raw";
import s16 from "@material-symbols/svg-400/rounded/close.svg?raw";
import s17 from "@material-symbols/svg-400/rounded/delete.svg?raw";
import s18 from "@material-symbols/svg-400/rounded/chevron_right.svg?raw";
import s19 from "@material-symbols/svg-400/rounded/save.svg?raw";
import s20 from "@material-symbols/svg-400/rounded/toggle_on.svg?raw";
import s21 from "@material-symbols/svg-400/rounded/toggle_off.svg?raw";
const icons = {
  translate,
  search,
  eco,
  public: globe,
  select_window,
  tab_move,
  call_merge,
  recycling,
  keep,
  lock,
  more_horiz,
  filter_vintage: s0,
  add: s1,
  bookmarks: s2,
  rss_feed: s3,
  code: s4,
  hub: s5,
  shield: s6,
  shield_lock: s7,
  arrow_back: s8,
  arrow_forward: s9,
  refresh: s10,
  bookmark: s11,
  "bookmark-fill": s12,
  person: s13,
  work: s14,
  visibility_off: s15,
  close: s16,
  delete: s17,
  chevron_right: s18,
  save: s19,
  toggle_on: s20,
  toggle_off: s21,
};
export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 -960 960 960" fill="currentColor">
      {Array.from(icons[name].matchAll(/<path d="([^"]+)"/g), ([, d], i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
export const containers = { personal: "person", work: "work", private: "visibility_off" } as const;
