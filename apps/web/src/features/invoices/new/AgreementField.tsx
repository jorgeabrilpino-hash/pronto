import { useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { ErrorNotice } from '@/components/ErrorNotice';
import { IconDoc, IconUpload } from '@/components/icons';
import { classify, type Uploaded, uploadAttachment } from '../upload';

interface Props {
  document: Uploaded | null;
  onDocument: (document: Uploaded) => void;
  agreed: boolean;
  onAgreed: (agreed: boolean) => void;
  uploading: boolean;
  onUploading: (uploading: boolean) => void;
  /** Show what is still missing, after a first try to send. */
  showMissing: boolean;
}

function Missing({ children }: { children: string }) {
  return <p className="text-sm font-semibold text-danger">{children}</p>;
}

/**
 * Above 30 days the written agreement is attached, not only declared. Pronto stores the
 * file and shows it to both parties; it does not verify it, and the screen says so.
 */
export function AgreementField(props: Props) {
  const { document, agreed, uploading, showMissing } = props;
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<unknown>(null);

  async function pick(file: File) {
    setError(null);
    const kind = classify(file)?.kind;
    if (kind !== 'pdf' && kind !== 'image') {
      setError({ code: 'ATTACHMENT_INVALID' });
      return;
    }
    props.onUploading(true);
    try {
      props.onDocument(await uploadAttachment(file));
    } catch (e) {
      setError(e);
    } finally {
      props.onUploading(false);
    }
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-card border border-line bg-ivory p-4">
      <legend className="sr-only">Acuerdo de plazo mayor a 30 días</legend>
      <p className="font-semibold">El plazo pasa de 30 días</p>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Documento del acuerdo"
        accept="application/pdf,image/jpeg,image/png"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void pick(f);
        }}
      />
      {document ? (
        <p className="flex items-center gap-2 text-[15px]">
          <IconDoc size={18} />
          <span className="min-w-0 truncate font-semibold">{document.name}</span>
        </p>
      ) : null}
      <Button
        variant="secondary"
        className="self-start"
        loading={uploading}
        loadingLabel="Subiendo…"
        onClick={() => input.current?.click()}
      >
        <IconUpload size={18} />
        {document ? 'Cambiar acuerdo' : 'Adjuntar el acuerdo'}
      </Button>
      <p className="text-sm text-muted">PDF o foto de hasta 5 MB.</p>
      {showMissing && !document ? <Missing>Adjunta el documento del acuerdo</Missing> : null}
      {error ? <ErrorNotice error={error} onAction={() => input.current?.click()} /> : null}
      <label className="flex min-h-11 items-start gap-3 text-[15px]">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => props.onAgreed(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-ink"
        />
        <span>
          Tenemos un acuerdo escrito con escritura pública o firmas legalizadas, y no es abusivo
          para mí. Adjunto el documento.
        </span>
      </label>
      {showMissing && !agreed ? <Missing>Marca la declaración para continuar</Missing> : null}
      <p className="text-sm text-muted">
        Pronto no verifica este documento ni confirma que cumpla la ley.
      </p>
    </fieldset>
  );
}
