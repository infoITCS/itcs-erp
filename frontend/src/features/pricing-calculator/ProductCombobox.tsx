import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { ProductOption } from "@/features/sales/shared.tsx";

export interface ProductSelection {
  name: string;
  product: ProductOption | null;
}

interface Props {
  value: string;
  products: ProductOption[];
  customNames: string[];
  onChange: (selection: ProductSelection) => void;
}

interface Box {
  left: number;
  top: number;
  width: number;
}

export function ProductCombobox({ value, products, customNames, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [highlighted, setHighlighted] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const options = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products
      .filter(
        (product) =>
          term.length === 0 ||
          product.name.toLowerCase().includes(term) ||
          product.code.toLowerCase().includes(term),
      )
      .slice(0, 50);
  }, [products, query]);

  const customMatches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term.length === 0) {
      return [];
    }
    return customNames.filter((name) => name.toLowerCase().includes(term)).slice(0, 10);
  }, [customNames, query]);

  const trimmed = query.trim();
  const canUseCustom =
    trimmed.length > 0 && !products.some((product) => product.name.toLowerCase() === trimmed.toLowerCase());
  const optionCount = options.length + customMatches.length + (canUseCustom ? 1 : 0);

  function measure() {
    const element = inputRef.current;
    if (!element) {
      return;
    }
    const rect = element.getBoundingClientRect();
    setBox({ left: rect.left, top: rect.bottom + 4, width: Math.max(rect.width, 320) });
  }

  function openList() {
    measure();
    setOpen(true);
    setHighlighted(0);
  }

  useEffect(() => {
    if (!open) {
      return;
    }
    const update = () => measure();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handler = (event: MouseEvent) => {
      const target = event.target as Node;
      if (inputRef.current?.contains(target)) {
        return;
      }
      if (listRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  function chooseProduct(product: ProductOption) {
    onChange({ name: product.name, product });
    setQuery(product.name);
    setOpen(false);
  }

  function chooseCustom(name: string) {
    onChange({ name, product: null });
    setQuery(name);
    setOpen(false);
    inputRef.current?.blur();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        openList();
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((current) => Math.min(optionCount - 1, current + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((current) => Math.max(0, current - 1));
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (highlighted < options.length) {
        chooseProduct(options[highlighted]);
      } else if (highlighted < options.length + customMatches.length) {
        chooseCustom(customMatches[highlighted - options.length]);
      } else if (canUseCustom) {
        chooseCustom(trimmed);
      }
    }
  }

  const dropdown =
    open && box
      ? createPortal(
          <div
            ref={listRef}
            style={{ position: "fixed", left: box.left, top: box.top, width: box.width, zIndex: 90 }}
            className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-2xl"
          >
            {optionCount === 0 ? (
              <p className="px-3 py-4 text-xs text-slate-500">No matching products. Type a custom item name.</p>
            ) : null}

            {options.length > 0 ? (
              <p className="sticky top-0 bg-slate-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Products
              </p>
            ) : null}
            {options.map((product, index) => (
              <button
                key={product.id}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseProduct(product)}
                onMouseEnter={() => setHighlighted(index)}
                className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition ${
                  highlighted === index ? "bg-emerald-50" : "hover:bg-slate-50"
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-slate-900">{product.name}</span>
                  <span className="mt-0.5 block text-[10px] text-slate-500">
                    {product.code}
                    {product.taxCode ? ` | GST ${product.taxCode}` : " | No tax code"}
                    {product.unitOfMeasure ? ` | ${product.unitOfMeasure}` : ""}
                  </span>
                </span>
                {product.currentPrice ? (
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-700">
                    {product.currentPriceCurrency ?? "PKR"} {Number(product.currentPrice).toFixed(2)}
                  </span>
                ) : null}
              </button>
            ))}

            {customMatches.length > 0 ? (
              <p className="sticky top-0 bg-slate-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Custom items
              </p>
            ) : null}
            {customMatches.map((name, index) => {
              const position = options.length + index;
              return (
                <button
                  key={`custom-${name}`}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseCustom(name)}
                  onMouseEnter={() => setHighlighted(position)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition ${
                    highlighted === position ? "bg-emerald-50" : "hover:bg-slate-50"
                  }`}
                >
                  <span className="truncate text-xs font-semibold text-slate-900">{name}</span>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                    Custom
                  </span>
                </button>
              );
            })}

            {canUseCustom ? (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseCustom(trimmed)}
                className={`flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-left text-xs font-semibold text-emerald-800 transition ${
                  highlighted === optionCount - 1 ? "bg-emerald-50" : "hover:bg-emerald-50"
                }`}
              >
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">New</span>
                Use custom item &quot;{trimmed}&quot;
              </button>
            ) : null}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        value={query}
        placeholder="Search products or type a custom item"
        onChange={(event) => {
          setQuery(event.target.value);
          onChange({ name: event.target.value, product: null });
          if (!open) {
            openList();
          }
        }}
        onFocus={openList}
        onClick={openList}
        onKeyDown={handleKeyDown}
        className="h-8 w-full rounded-lg border border-transparent px-2 text-xs font-semibold text-slate-900 transition hover:border-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none"
      />
      {dropdown}
    </div>
  );
}
