'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus, X } from 'lucide-react';
import type { DeliveryZone } from '@/lib/app-settings';

/**
 * The areas the shop delivers to, each with its fee, as rows the owner adds and
 * removes. Each row is a pair of named fields; the server pairs and cleans them.
 */
export function ZonesEditor({ zones, currency }: { zones: DeliveryZone[]; currency: string }) {
  const t = useTranslations('menuSettings');
  const [rows, setRows] = useState<{ name: string; fee: string }[]>(
    zones.length ? zones.map((zone) => ({ name: zone.name, fee: String(zone.fee) })) : []
  );
  const set = (index: number, patch: Partial<{ name: string; fee: string }>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <div className="space-y-2 md:col-span-2" data-testid="delivery-zones">
      {/* read by the server from the fields themselves (zone_name / zone_fee), so autofill and pasting are kept too */}
      <input type="hidden" name="zones_shown" value="1" />
      <p className="text-sm font-medium">{t('zonesTitle')}</p>
      <p className="hint-text">{t('zonesHint')}</p>
      {rows.map((row, index) => (
        <div key={index} className="flex items-center gap-2" data-testid="zone-row">
          <input
            name="zone_name"
            value={row.name}
            onChange={(event) => set(index, { name: event.target.value })}
            placeholder={t('zoneNamePh')}
            maxLength={60}
            aria-label={t('zoneName')}
            className="input flex-1"
          />
          <input
            name="zone_fee"
            value={row.fee}
            onChange={(event) => set(index, { fee: event.target.value })}
            inputMode="decimal"
            dir="ltr"
            aria-label={t('zoneFee')}
            placeholder="25"
            className="input w-24 text-center"
          />
          <span className="text-xs text-muted-foreground">{currency}</span>
          <button
            type="button"
            onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
            aria-label={t('zoneRemove')}
            className="grid h-8 w-8 place-items-center rounded-md border text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      <button
        type="button"
        data-testid="zone-add"
        onClick={() => setRows((current) => [...current, { name: '', fee: '' }])}
        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
      >
        <Plus className="h-3.5 w-3.5" />
        {t('zoneAdd')}
      </button>
    </div>
  );
}
