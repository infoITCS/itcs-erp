import { useEffect, useState } from "react";
import { Modal } from "@/components/modals/Modal.tsx";
import { Button } from "@/components/ui/Button.tsx";
import { Input } from "@/components/ui/Input.tsx";
import type { CustomerOption } from "@/features/sales/shared.tsx";

export interface SaveCalculationInput {
  name: string;
  customerId?: string;
  notes?: string;
}

interface Props {
  open: boolean;
  busy: boolean;
  defaultName: string;
  defaultCustomerId?: string | null;
  defaultNotes?: string | null;
  customers: CustomerOption[];
  error: string | null;
  isUpdate: boolean;
  onClose: () => void;
  onSave: (input: SaveCalculationInput) => void;
}

export function SaveCalculationModal({
  open,
  busy,
  defaultName,
  defaultCustomerId,
  defaultNotes,
  customers,
  error,
  isUpdate,
  onClose,
  onSave,
}: Props) {
  const [name, setName] = useState(defaultName);
  const [customerId, setCustomerId] = useState(defaultCustomerId ?? "");
  const [notes, setNotes] = useState(defaultNotes ?? "");

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setCustomerId(defaultCustomerId ?? "");
      setNotes(defaultNotes ?? "");
    }
  }, [open, defaultName, defaultCustomerId, defaultNotes]);

  return (
    <Modal
      open={open}
      title={isUpdate ? "Save Changes" : "Save Pricing Calculation"}
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            className="bg-emerald-700 hover:bg-emerald-800"
            disabled={busy || name.trim().length === 0}
            onClick={() =>
              onSave({
                name: name.trim(),
                customerId: customerId || undefined,
                notes: notes.trim() || undefined,
              })
            }
          >
            {busy ? "Saving..." : isUpdate ? "Save Changes" : "Save Calculation"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pcalc-name">
            Calculation Name <span className="text-rose-500">*</span>
          </label>
          <Input
            id="pcalc-name"
            value={name}
            maxLength={200}
            placeholder="e.g. Laptop rollout - Acme Corp"
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pcalc-customer">
            Customer (optional)
          </label>
          <select
            id="pcalc-customer"
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
          >
            <option value="">- No customer -</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.displayName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700" htmlFor="pcalc-notes">
            Notes (optional)
          </label>
          <textarea
            id="pcalc-notes"
            rows={3}
            maxLength={4000}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
