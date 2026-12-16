export function toggle(books: string[], u: string) {
  return books.includes(u) ? books.filter((b) => b !== u) : [u, ...books];
}
