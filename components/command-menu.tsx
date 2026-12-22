"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from "react";
import type { NavCopy } from "@/content/site";
import { copyText } from "@/lib/clipboard";
import { hrefOn, isPage } from "@/lib/nav/href";
import { narrow, stepped, type MenuGroup, type MenuItem } from "@/lib/nav/menu";

type Props = {
  /** The page the menu is shown on. A line that leads to a place on it scrolls there. */
  page: string;
  groups: MenuGroup[];
  copy: NavCopy["menu"];
  /** The address "Copy email" copies. */
  email: string;
  /** Closes the menu. */
  onDone: () => void;
};

/** Once the address is copied the menu says so for this long, in ms, and then closes. */
const CLOSE_AFTER = 900;

/**
 * What is inside the Cmd+K menu: a search field and the list it narrows.
 *
 * The keyboard never leaves the field. The arrow keys move a mark through the list, Enter chooses
 * the marked line, and Escape closes the menu, which the dialog around this does by itself. Screen
 * readers follow the mark, since the field names the marked line as its active one. A pointer can
 * choose any line directly.
 */
export function CommandMenu({ page, groups, copy, email, onDone }: Props) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  /** Whether the address was copied, once that has been tried. */
  const [copied, setCopied] = useState<boolean | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const found = narrow(groups, query);
  const lines = found.flatMap((group) => group.items);
  const marked: MenuItem | undefined = lines[Math.min(at, lines.length - 1)];
  const lineId = (item: MenuItem) => `${id}-${item.id}`;

  // Copied: the menu says so for a moment, then closes.
  const close = useEffectEvent(onDone);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(close, CLOSE_AFTER);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // The marked line is kept in view as the mark moves.
  useEffect(() => {
    if (marked) list.current?.querySelector(`[data-line="${marked.id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [marked]);

  /** After a jump the keyboard goes on from where the page went, not from where it was before the menu. */
  const jump = (href: string) => {
    onDone();
    const target = document.getElementById(href.slice(1));
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };

  const copyEmail = async () => setCopied(await copyText(email));

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setAt(stepped(Math.min(at, lines.length - 1), event.key === "ArrowDown" ? 1 : -1, lines.length));
    } else if (event.key === "Enter" && marked) {
      event.preventDefault();
      // A click, so a link is followed exactly as if it had been pressed.
      document.getElementById(lineId(marked))?.click();
    }
  };

  /** What became of copying the address, once it has been tried. */
  const outcome = copied === null ? undefined : copied ? copy.copied : copy.failed;

  return (
    <div className="menu-panel">
      <input
        type="text"
        className="menu-search"
        role="combobox"
        aria-label={copy.search}
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={marked ? lineId(marked) : undefined}
        placeholder={copy.search}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setAt(0);
        }}
        onKeyDown={onKey}
      />

      <div ref={list} id={`${id}-list`} className="menu-list" role="listbox" aria-label={copy.title}>
        {found.map((group, index) => (
          <div key={group.title} role="group" aria-labelledby={`${id}-group-${index}`}>
            <p id={`${id}-group-${index}`} className="work-label menu-group">
              {group.title}
            </p>
            {group.items.map((item) => {
              const shared = {
                id: lineId(item),
                role: "option",
                className: "menu-line",
                "aria-selected": item === marked,
                "data-line": item.id,
                tabIndex: -1,
                // The mark follows a pointer that moves, not a list that scrolls under a still one.
                onPointerMove: () => setAt(lines.indexOf(item)),
              } as const;
              const body = (
                <>
                  <span>{item.label}</span>
                  {item.hint && <span className="menu-hint">{("action" in item && outcome) || item.hint}</span>}
                </>
              );
              if ("action" in item) {
                return (
                  <button key={item.id} type="button" {...shared} onClick={copyEmail}>
                    {body}
                  </button>
                );
              }
              // A place on this page, another page of the site, or a file.
              const to = hrefOn(page, item.href);
              return to.startsWith("#") ? (
                <a key={item.id} href={to} {...shared} onClick={() => jump(to)}>
                  {body}
                </a>
              ) : isPage(to) ? (
                <Link key={item.id} href={to} {...shared} onClick={onDone}>
                  {body}
                </Link>
              ) : (
                <a key={item.id} href={to} {...shared} onClick={onDone}>
                  {body}
                </a>
              );
            })}
          </div>
        ))}
        {lines.length === 0 && <p className="menu-empty">{copy.empty}</p>}
      </div>

      <p className="menu-keys" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> {copy.hints.move}
        </span>
        <span>
          <kbd>↵</kbd> {copy.hints.choose}
        </span>
        <span>
          <kbd>esc</kbd> {copy.hints.close}
        </span>
      </p>

      <p role="status" className="sr-only">
        {outcome}
      </p>
    </div>
  );
}
