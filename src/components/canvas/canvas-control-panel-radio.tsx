import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";

interface RadioOptionProps<Value extends string> {
  isActive: boolean;
  label: string;
  onSelect: (value: Value) => void;
  value: Value;
}

/**
 * One exclusive option as a round glass checkbox (behaves as a radio: checking
 * one selects it, and unchecking the active one is refused). The kit's checkbox
 * keeps its own state, so a refused press remounts it and restores focus.
 */
export const RadioOption = <Value extends string>({
  isActive,
  label,
  onSelect,
  value,
}: RadioOptionProps<Value>) => {
  const [refusal, setRefusal] = useState({ count: 0, restoreFocus: false });
  const optionRef = useRef<HTMLDivElement>(null);
  const handleChange = useCallback(
    (checked: boolean) => {
      if (checked) {
        onSelect(value);
      } else {
        const restoreFocus =
          optionRef.current?.matches(":focus-within") ?? false;
        setRefusal(({ count }) => ({ count: count + 1, restoreFocus }));
      }
    },
    [onSelect, value]
  );
  useLayoutEffect(() => {
    if (refusal.restoreFocus) {
      optionRef.current
        ?.querySelector<HTMLElement>('[role="checkbox"]')
        ?.focus({ preventScroll: true });
    }
  }, [refusal]);

  return (
    <div
      className="w-fit [&_label]:-ml-2 [&_label]:pl-2 [&>div]:gap-2"
      ref={optionRef}
    >
      <Checkbox
        checked={isActive}
        key={refusal.count}
        label={label}
        onChange={handleChange}
        shape="circle"
        size="sm"
      />
    </div>
  );
};
