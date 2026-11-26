import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconAlert } from '@/components/icons';
import { IDENTITY_MESSAGES, IdentityError } from '@/identity/errors';

interface Props {
  error: unknown;
  onAction?: (() => void) | undefined;
  actionLabel?: string | undefined;
}

/** The app's error notice, which also speaks for email and Google problems. */
export function AccessNotice({ error, onAction, actionLabel }: Props) {
  if (!(error instanceof IdentityError)) {
    return (
      <ErrorNotice error={error} {...(onAction ? { onAction } : {})} actionLabel={actionLabel} />
    );
  }
  const copy = IDENTITY_MESSAGES[error.kind];
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-card border border-danger bg-danger-tint p-4"
    >
      <p className="flex items-center gap-2 font-semibold text-danger">
        <IconAlert />
        <span>{copy.message}</span>
      </p>
      {onAction ? (
        <Button variant="secondary" onClick={onAction} className="self-start">
          {actionLabel ?? copy.action}
        </Button>
      ) : null}
    </div>
  );
}
