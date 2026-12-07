import { quoteRequestSchema, type QuoteRequest } from '@fena/shared';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCreateOrder, useProducts, useQuote } from '../api/hooks';
import { useCart } from '../cart/context';
import { EmptyState } from '../components/EmptyState';
import { ErrorText } from '../components/ErrorText';
import { OrderSummary } from '../components/OrderSummary';
import { ProductImage } from '../components/ProductImage';
import { QuantityStepper } from '../components/QuantityStepper';
import { ApiError } from '../api/client';
import { errorCode, errorMessage } from '../lib/errors';
import { useDebouncedValue } from '../lib/useDebouncedValue';

const EMAIL_ERRORS = ['customer_not_found'];
const COUPON_ERRORS = [
  'coupon_not_found',
  'coupon_expired',
  'coupon_already_used',
  'coupon_not_applicable',
];
const LINE_ERRORS = ['price_unavailable', 'insufficient_stock', 'product_not_found'];

function buildRequest(
  email: string,
  couponCode: string,
  items: QuoteRequest['items'],
): QuoteRequest | null {
  const parsed = quoteRequestSchema.safeParse({ email, couponCode, items });
  return parsed.success ? parsed.data : null;
}

function lineErrorProductId(error: unknown) {
  if (error instanceof ApiError && LINE_ERRORS.includes(error.code)) {
    return error.details?.productId as string | undefined;
  }
  return undefined;
}

export function CartPage() {
  const { items, dispatch, email, setEmail, couponCode, setCouponCode } = useCart();
  const products = useProducts();
  const navigate = useNavigate();
  const createOrder = useCreateOrder();

  // A stable object lets the debounce settle instead of restarting on every render.
  const request = useMemo(() => buildRequest(email, couponCode, items), [email, couponCode, items]);
  const debouncedRequest = useDebouncedValue(request);
  const quote = useQuote(debouncedRequest);

  const settled = request === debouncedRequest;
  const quoteError = settled ? quote.error : null;
  const code = quoteError ? errorCode(quoteError) : null;
  // Shown only after the field was left, so typing is not interrupted.
  const [emailTouched, setEmailTouched] = useState(false);
  const emailFormatError =
    emailTouched && !quoteRequestSchema.shape.email.safeParse(email).success
      ? 'Enter a valid email address, e.g. name@example.com.'
      : null;
  const emailError =
    emailFormatError ?? (code && EMAIL_ERRORS.includes(code) ? errorMessage(code) : null);
  const couponError = code && COUPON_ERRORS.includes(code) ? errorMessage(code) : null;
  const errorProductId = lineErrorProductId(quoteError);
  const generalError =
    code && !emailError && !couponError && !errorProductId ? errorMessage(code) : null;

  const quoteReady =
    request !== null && settled && quote.isSuccess && !quote.isPlaceholderData && !quote.isFetching;

  const productOf = (id: string) => products.data?.find((p) => p.id === id);
  const productName = (id: string) => productOf(id)?.name ?? id;

  const placeOrder = () => {
    if (!request) {
      return;
    }
    createOrder.mutate(request, {
      onSuccess: (order) => {
        dispatch({ type: 'clear' });
        setCouponCode('');
        navigate(`/orders/${order.id}`);
      },
    });
  };

  if (items.length === 0) {
    return (
      <>
        <h1>Cart</h1>
        <EmptyState title="Your cart is empty">
          <p className="muted">Add a few products to see a live quote with VAT and coupons.</p>
          <Link to="/" className="button primary">
            Browse products
          </Link>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <h1>Cart</h1>
      <div className="cart-layout">
        <div>
          <ul className="cart-lines panel">
            {items.map((item) => (
              <li key={item.productId} className="cart-line">
                <ProductImage
                  productId={item.productId}
                  name={productName(item.productId)}
                  category={productOf(item.productId)?.category ?? null}
                  size="thumb"
                />
                <span className="cart-line-name">{productName(item.productId)}</span>
                <QuantityStepper
                  size="sm"
                  value={item.quantity}
                  label={productName(item.productId)}
                  onChange={(quantity) =>
                    dispatch({ type: 'setQuantity', productId: item.productId, quantity })
                  }
                />
                <button
                  type="button"
                  className="link-button"
                  onClick={() => dispatch({ type: 'remove', productId: item.productId })}
                >
                  Remove
                </button>
                {errorProductId === item.productId && (
                  <p className="error cart-line-error" role="alert">
                    {errorMessage(code!)} Remove it or change the quantity to continue.
                  </p>
                )}
              </li>
            ))}
          </ul>

          <form
            className="panel form"
            onSubmit={(event) => {
              event.preventDefault();
              setEmailTouched(true);
            }}
          >
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onBlur={() => setEmailTouched(true)}
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? 'email-error' : undefined}
              />
              {emailError && (
                <p className="error" id="email-error" role="alert">
                  {emailError}
                </p>
              )}
            </div>
            <div className="field">
              <label htmlFor="coupon">Coupon code (optional)</label>
              <input
                id="coupon"
                value={couponCode}
                onChange={(event) => setCouponCode(event.target.value)}
                aria-invalid={couponError ? true : undefined}
                aria-describedby={couponError ? 'coupon-error' : undefined}
              />
              {couponError && (
                <p className="error" id="coupon-error" role="alert">
                  {couponError}
                </p>
              )}
            </div>
          </form>
        </div>

        <div className="cart-summary">
          {!request && (
            <p className="muted panel">Enter your email to see prices in your currency.</p>
          )}
          {request && quote.isFetching && !quote.data && <p>Calculating…</p>}
          {generalError && (
            <p className="error" role="alert">
              {generalError}
            </p>
          )}
          {quote.data && !quoteError && <OrderSummary data={quote.data} />}
          <button
            type="button"
            className="primary wide"
            onClick={placeOrder}
            disabled={!quoteReady || createOrder.isPending}
          >
            {createOrder.isPending ? 'Placing order…' : 'Place order'}
          </button>
          <ErrorText error={createOrder.error} />
        </div>
      </div>
    </>
  );
}
