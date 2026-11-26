import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';

/** Starting over abandons the current demo accounts, so it is always confirmed. */
export function ResetDemoSheet({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Sheet open={open} title="¿Reiniciar la demo?" onClose={onCancel}>
      <p className="text-[15px]">
        Creamos cuentas nuevas. Las de ahora, con sus facturas y su dinero de prueba, no se podrán
        recuperar.
      </p>
      <Button onClick={onConfirm}>Sí, reiniciar</Button>
      <Button variant="text" onClick={onCancel}>
        Cancelar
      </Button>
    </Sheet>
  );
}
