import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProductImage } from '../src/components/ProductImage';

describe('ProductImage', () => {
  it('picks an icon by name, then by category', () => {
    const { container } = render(
      <>
        <ProductImage productId="prod_001" name="Oslo 3-Seater Sofa" category="furniture" />
        <ProductImage productId="prod_x" name="Something" category="electronics" />
        <ProductImage productId="prod_y" name="Something" category={null} />
      </>,
    );
    const icons = [...container.querySelectorAll('.product-image')].map((el) =>
      el.getAttribute('data-icon'),
    );
    expect(icons).toEqual(['sofa', 'laptop', 'box']);
  });

  it('derives the same colours from the same id and hides the art from screen readers', () => {
    const { container } = render(
      <>
        <ProductImage productId="prod_006" name="A" category={null} />
        <ProductImage productId="prod_006" name="B" category={null} />
      </>,
    );
    const [a, b] = [...container.querySelectorAll<HTMLElement>('.product-image')];
    expect(a!.style.background).toBe(b!.style.background);
    expect(a!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
