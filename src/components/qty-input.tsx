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
      value={text}
      disabled={disabled}
      onFocus={(e) => e.target.select()} // typing replaces the number instead of adding to it
      onChange={(e) => {
        const typed = e.target.value.trim();
        setText(typed);
        onChange(/^\d{1,7}$/.test(typed) ? Number(typed) : -1);
      }}
      className={`h-10 w-[4.5rem] rounded-sm border bg-surface px-2 text-right tabular-nums ${changed ? "border-danger font-bold" : "border-nota-line"}`}
    />
  );
}
