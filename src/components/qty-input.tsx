"use client";
// Quantity box of the order form. Keeps exactly what the owner typed; anything that is not a whole number
// is reported as -1, so "1,5" shows a message instead of silently becoming 15.
import { useState } from "react";

export function QtyInput({ label, value, changed, disabled, onChange }: { label: string; value: number; changed: boolean; disabled?: boolean; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <input
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      data-typing="qty"
      value={text}
      disabled={disabled}
      onFocus={(e) => e.target.select()} // typing replaces the number instead of adding to it
      onChange={(e) => {
        const typed = e.target.value.trim();
        setText(typed);
        onChange(/^\d{1,7}$/.test(typed) ? Number(typed) : -1);
      }}
      style={{ minWidth: `calc(${Math.max(3, text.length)}ch + 16px)` }} // never cut a digit off a number the owner is about to approve
      className={`h-11 w-full scroll-my-[min(1.25rem,2dvh)] rounded-md border-2 bg-surface px-[6px] text-right text-lg ${changed ? "border-danger font-bold" : "border-nota-line font-semibold"}`}
    />
  );
}
