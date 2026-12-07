import { useState, type KeyboardEvent } from 'react';
import { MAX_QUANTITY } from '../cart/reducer';

type Props = {
  value: number;
  onChange: (quantity: number) => void;
  label: string;
  min?: number;
  max?: number;
  size?: 'sm' | 'md';
  disabled?: boolean;
};

export function QuantityStepper({
  value,
  onChange,
  label,
  min = 1,
  max = MAX_QUANTITY,
  size = 'md',
  disabled = false,
}: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (quantity: number) => Math.min(max, Math.max(min, Math.trunc(quantity) || min));

  const set = (quantity: number) => {
    setDraft(null);
    const next = clamp(quantity);
    if (next !== value) {
      onChange(next);
    }
  };

  const commit = () => {
    if (draft !== null) {
      set(Number(draft));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      commit();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      set(value + 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      set(value - 1);
    }
  };

  return (
    <div className={`stepper stepper-${size}`}>
      <button
        type="button"
        aria-label={`Decrease quantity of ${label}`}
        disabled={disabled || value <= min}
        onClick={() => set(value - 1)}
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={`Quantity of ${label}`}
        value={draft ?? String(value)}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      <button
        type="button"
        aria-label={`Increase quantity of ${label}`}
        disabled={disabled || value >= max}
        onClick={() => set(value + 1)}
      >
        +
      </button>
    </div>
  );
}
