import { errorCode, errorMessage } from '../lib/errors';

export function ErrorText({ error, id }: { error: unknown; id?: string }) {
  if (!error) {
    return null;
  }
  return (
    <p className="error" role="alert" id={id}>
      {errorMessage(errorCode(error))}
    </p>
  );
}
