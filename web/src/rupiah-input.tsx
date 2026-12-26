import { useRef, type ChangeEvent, type Ref } from "react";

const grouping = new Intl.NumberFormat("id-ID");
const maximum = 2_000_000_000;
const grouped = /^\d{1,3}(?:\.\d{3})+$/;

export function parseRupiah(value: string) {
  return Number(value.replaceAll(".", ""));
}

export function RupiahInput({
  name,
  defaultValue,
  disabled,
  ref,
  min = 0,
  max = maximum,
  onValueChange,
}: {
  name: string;
  defaultValue?: number;
  disabled?: boolean;
  ref?: Ref<HTMLInputElement>;
  min?: number;
  max?: number;
  onValueChange?: (amount: number | undefined, error: string) => void;
}) {
  const initial =
    defaultValue === undefined ? "" : grouping.format(defaultValue);
  const previous = useRef(initial);
  const incompleteGroup = useRef(false);

  function format(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const { inputType, data } = event.nativeEvent as InputEvent;
    let text = input.value;
    let cursor = input.selectionStart ?? text.length;

    // Backspace and Delete should remove a digit even next to a separator.
    if (
      !incompleteGroup.current &&
      (inputType === "deleteContentBackward" ||
        inputType === "deleteContentForward") &&
      previous.current === text.slice(0, cursor) + "." + text.slice(cursor)
    ) {
      if (inputType === "deleteContentBackward") cursor--;
      text = text.slice(0, cursor) + text.slice(cursor + 1);
    }

    const value = text
      .trim()
      .replace(/^rp\s*/i, "")
      .replace(/,00$/, "");
    // A manually entered separator must have three digits after it before
    // submission. Automatically inserted separators still reflow as usual.
    const explicit =
      incompleteGroup.current ||
      data?.includes(".") ||
      inputType === "insertFromPaste" ||
      (data?.length ?? 0) > 1;
    incompleteGroup.current =
      explicit && value.includes(".") && !grouped.test(value);
    if (!/^[\d.]*$/.test(value) || incompleteGroup.current) {
      const error = "Masukkan rupiah bulat, misalnya 7.000.000.";
      input.setCustomValidity(error);
      onValueChange?.(undefined, error);
      previous.current = text;
      return;
    }

    const amount = parseRupiah(value);
    const empty = !/\d/.test(value);
    const error =
      !empty && amount < min
        ? "Nominal minimal Rp" + grouping.format(min) + "."
        : amount > max
          ? "Nominal maksimal Rp" + grouping.format(max) + "."
          : "";
    input.setCustomValidity(error);
    onValueChange?.(empty || error ? undefined : amount, error);
    const display = empty
      ? ""
      : Number.isSafeInteger(amount)
        ? grouping.format(amount)
        : text;
    previous.current = display;
    if (display === input.value) return;

    // Keep the same number of digits to the right while grouping changes.
    let right = text.slice(cursor).replace(/\D/g, "").length;
    let position = display.length;
    while (position > 0 && right > 0) {
      if (display[--position] !== ".") right--;
    }
    input.value = display;
    input.setSelectionRange(position, position);
  }

  return (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      name={name}
      defaultValue={initial}
      disabled={disabled}
      required
      onChange={format}
    />
  );
}
