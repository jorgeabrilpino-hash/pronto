import { useState } from 'react';
import { Button } from '@/components/Button';
import { IconCheck, IconCopy } from '@/components/icons';

/** Copies the full public address. Says "copied" only when the clipboard accepted it. */
export function CopyAddress({
  address,
  label = 'Copiar dirección',
  className = '',
}: {
  address: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      // No clipboard access: the written address stays on screen.
      setCopied(false);
    }
  }

  return (
    <Button variant="secondary" onClick={() => void copy()} className={className}>
      {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
      <span aria-live="polite">{copied ? 'Dirección copiada' : label}</span>
    </Button>
  );
}
