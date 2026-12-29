/** A new element with a class, and text or children. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.append(...children);
  return e;
}

/** Puts names in for {words}, as in "Press {reset}". */
export const fill = (text: string, name: (word: string) => string): string => text.replace(/\{(\w+)\}/g, (_, word: string) => name(word));
