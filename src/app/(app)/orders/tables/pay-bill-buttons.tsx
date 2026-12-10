import { Banknote, CreditCard } from 'lucide-react';
import { ReadySubmit } from '@/components/ready-submit';
import { closeTableBillAction } from '../actions';

/** "Paid cash" and "Paid by card" for one table's bill. */
export function PayBillButtons({
  branchId,
  tableLabel,
  orderIds,
  labels,
}: {
  branchId: string;
  tableLabel: string;
  orderIds: string[];
  labels: { cash: string; card: string; saving: string };
}) {
  return (
    <>
      {(['cash', 'card'] as const).map((method) => (
        <form key={method} action={closeTableBillAction} className="flex-1">
          <input type="hidden" name="method" value={method} />
          <input type="hidden" name="branch" value={branchId} />
          <input type="hidden" name="table" value={tableLabel} />
          {orderIds.map((id) => (
            <input key={id} type="hidden" name="order" value={id} />
          ))}
          <ReadySubmit
            data-testid={`pay-${method}`}
            pendingLabel={labels.saving}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold disabled:opacity-60 ${
              method === 'cash' ? 'bg-primary text-primary-foreground' : 'border border-primary text-primary'
            }`}
          >
            {method === 'cash' ? <Banknote className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
            {method === 'cash' ? labels.cash : labels.card}
          </ReadySubmit>
        </form>
      ))}
    </>
  );
}
