import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { QuantityStepper } from '../src/components/QuantityStepper';

function Harness({ initial, onChange }: { initial: number; onChange: (q: number) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <QuantityStepper
      value={value}
      label="Sofa"
      onChange={(quantity) => {
        setValue(quantity);
        onChange(quantity);
      }}
    />
  );
}

describe('QuantityStepper', () => {
  it('clamps a typed value on blur', async () => {
    const onChange = vi.fn();
    render(<Harness initial={1} onChange={onChange} />);
    const input = screen.getByLabelText('Quantity of Sofa');

    await userEvent.clear(input);
    await userEvent.type(input, '500');
    await userEvent.tab();

    expect(onChange).toHaveBeenLastCalledWith(100);
    expect(input).toHaveValue('100');
  });

  it('disables the buttons at the bounds', () => {
    const { rerender } = render(<QuantityStepper value={1} label="Sofa" onChange={() => {}} />);
    expect(screen.getByLabelText('Decrease quantity of Sofa')).toBeDisabled();

    rerender(<QuantityStepper value={100} label="Sofa" onChange={() => {}} />);
    expect(screen.getByLabelText('Increase quantity of Sofa')).toBeDisabled();
  });

  it('steps with buttons and arrow keys', async () => {
    const onChange = vi.fn();
    render(<Harness initial={2} onChange={onChange} />);

    await userEvent.click(screen.getByLabelText('Increase quantity of Sofa'));
    expect(onChange).toHaveBeenLastCalledWith(3);

    await userEvent.type(screen.getByLabelText('Quantity of Sofa'), '{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith(2);
  });
});
