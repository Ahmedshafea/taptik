'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { confirmMenuImport, previewMenuImport, type ImportState } from './actions';
import type { PlannedItem } from '@/lib/menu-import';

const LIST_LIMIT = 50;

function Submit({ children, pending: pendingLabel, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { pending: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" {...props} disabled={pending || props.disabled}>
      {pending ? pendingLabel : children}
    </button>
  );
}

export function ImportFlow({ money }: { money: { currency: string; locale: string } }) {
  const t = useTranslations('menuImport');
  const [preview, previewAction] = useActionState<ImportState, FormData>(previewMenuImport, { step: 'idle' });
  const [saved, saveAction] = useActionState<ImportState, FormData>(confirmMenuImport, { step: 'idle' });
  const [fileName, setFileName] = useState('');
  const [reset, setReset] = useState(0);

  const format = (value: number | null) =>
    value === null ? '—' : new Intl.NumberFormat(money.locale === 'en' ? 'en' : 'ar-EG-u-nu-latn', { maximumFractionDigits: 2 }).format(value);
  const shown = (field: string, value: string) => {
    if (field === 'available') return value === 'yes' ? t('yes') : value === 'no' ? t('no') : value;
    if (field === 'badge') return value === 'new' ? t('badge_new') : value === 'featured' ? t('badge_featured') : value;
    return value;
  };

  if (saved.step === 'done') {
    return (
      <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-950" data-testid="import-done" role="status">
        <p className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-5 w-5" />
          {t('done', saved.result as unknown as Record<string, number>)}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/menu" className="rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground">
            {t('doneCta')}
          </a>
          <a href="/menu/import" className="rounded-lg border border-emerald-400 px-3 py-1.5 text-sm font-semibold">
            {t('anotherImport')}
          </a>
        </div>
      </section>
    );
  }

  const error = saved.step === 'error' ? saved.code : preview.step === 'error' ? preview.code : null;
  const plan = preview.step === 'preview' && reset === 0 ? preview : null;

  return (
    <div className="space-y-5">
      {!plan ? (
        <>
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">{t('step1')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('step1Hint')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href="/menu/import/template"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"
                data-testid="import-template"
              >
                <FileSpreadsheet className="h-4 w-4" />
                {t('template')}
              </a>
              <a
                href="/menu/import/template?current=1"
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-muted"
                data-testid="import-current"
              >
                <FileSpreadsheet className="h-4 w-4" />
                {t('current')}
              </a>
            </div>
          </section>

          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">{t('step2')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('rules')}</p>
            <form action={(data) => { setReset(0); previewAction(data); }} className="mt-3 space-y-3">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-center hover:bg-muted/50">
                <Upload className="h-6 w-6 text-muted-foreground" />
                <span className="text-sm font-semibold">{fileName || t('chooseFile')}</span>
                <span className="text-xs text-muted-foreground">{t('fileHint')}</span>
                <input
                  type="file"
                  name="file"
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  required
                  className="sr-only"
                  data-testid="import-file"
                  onChange={(event) => setFileName(event.target.files?.[0]?.name ?? '')}
                />
              </label>
              {error ? (
                <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert" data-testid="import-error">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  {t(`error_${error}`)}
                </p>
              ) : null}
              <Submit
                pending={t('reading')}
                disabled={!fileName}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50"
                data-testid="import-preview"
              >
                {t('preview')}
              </Submit>
            </form>
          </section>
        </>
      ) : (
        <Preview
          plan={plan}
          format={format}
          shown={shown}
          saveAction={saveAction}
          onOther={() => {
            setReset((n) => n + 1);
            setFileName('');
          }}
          saveError={error}
        />
      )}
    </div>
  );
}

function Preview({
  plan: state,
  format,
  shown,
  saveAction,
  onOther,
  saveError,
}: {
  plan: Extract<ImportState, { step: 'preview' }>;
  format: (value: number | null) => string;
  shown: (field: string, value: string) => string;
  saveAction: (data: FormData) => void;
  onOther: () => void;
  saveError: string | null;
}) {
  const t = useTranslations('menuImport');
  const { plan } = state;
  const newSections = new Set(plan.newSections);
  const nothing = plan.newItems.length === 0 && plan.updatedItems.length === 0;
  const blocked = plan.overLimitBy > 0;

  const summary = [
    { key: 'sections', label: t('summaryNewSections'), value: plan.newSections.length },
    { key: 'new', label: t('summaryNewItems'), value: plan.newItems.length },
    { key: 'updated', label: t('summaryUpdated'), value: plan.updatedItems.length },
    { key: 'unchanged', label: t('summaryUnchanged'), value: plan.unchanged },
    { key: 'problems', label: t('summaryProblems'), value: plan.problems.length },
  ];
  const more = (list: unknown[], columns: number) =>
    list.length > LIST_LIMIT ? (
      <tfoot>
        <tr>
          <td colSpan={columns} className="text-xs text-muted-foreground">
            {t('andMore', { n: list.length - LIST_LIMIT })}
          </td>
        </tr>
      </tfoot>
    ) : null;

  return (
    <section className="space-y-4" data-testid="import-plan">
      <p className="text-sm text-muted-foreground">{t('fileLabel', { name: state.fileName })}</p>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-5">
        {summary.map((item) => (
          <div key={item.key} className="bg-card px-4 py-3 last:col-span-2 sm:last:col-span-1" data-summary={item.key}>
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className={`num mt-1 text-xl font-extrabold ${item.key === 'problems' && item.value > 0 ? 'text-destructive' : ''}`}>{item.value}</dd>
          </div>
        ))}
      </dl>

      {blocked ? (
        <p className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert" data-testid="import-over-limit">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {t('overLimit', { limit: plan.itemLimit ?? 0, n: plan.overLimitBy })}
        </p>
      ) : null}

      {plan.newItems.length > 0 ? (
        <Table title={t('newItemsTitle')} testId="import-new">
          <thead>
            <tr>
              <th>{t('colSection')}</th>
              <th>{t('colItem')}</th>
              <th className="text-end">{t('colPrice')}</th>
            </tr>
          </thead>
          <tbody>
            {plan.newItems.slice(0, LIST_LIMIT).map((item: PlannedItem) => (
              <tr key={item.line}>
                <td>
                  {item.section}
                  {newSections.has(item.section) ? (
                    <span className="ms-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">{t('newSectionTag')}</span>
                  ) : null}
                </td>
                <td className="font-medium">{item.name}</td>
                <td className="num text-end">{format(item.price)}</td>
              </tr>
            ))}
          </tbody>
          {more(plan.newItems, 3)}
        </Table>
      ) : null}

      {plan.updatedItems.length > 0 ? (
        <Table title={t('updatedTitle')} testId="import-updated">
          <thead>
            <tr>
              <th>{t('colItem')}</th>
              <th>{t('colChange')}</th>
            </tr>
          </thead>
          <tbody>
            {plan.updatedItems.slice(0, LIST_LIMIT).map((item: PlannedItem) => (
              <tr key={item.line}>
                <td className="font-medium">{item.name}</td>
                <td>
                  <ul className="space-y-0.5">
                    {item.changes?.map((change) => (
                      <li key={change.field} className="text-xs">
                        <span className="text-muted-foreground">{t(`field_${change.field}`)}: </span>
                        <span className="line-through opacity-60">{shown(change.field, change.from)}</span>
                        <span className="mx-1 inline-block rtl:rotate-180">→</span>
                        <span className="font-semibold">{shown(change.field, change.to)}</span>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
          {more(plan.updatedItems, 2)}
        </Table>
      ) : null}

      {plan.problems.length > 0 ? (
        <Table title={t('problemsTitle')} hint={t('problemsHint')} testId="import-problems" tone="warn">
          <thead>
            <tr>
              <th className="w-16">{t('colRow')}</th>
              <th>{t('colProblem')}</th>
            </tr>
          </thead>
          <tbody>
            {plan.problems.slice(0, LIST_LIMIT).map((problem, index) => (
              <tr key={`${problem.line}-${index}`}>
                <td className="num">{problem.line}</td>
                <td>{t(`problem_${problem.code}`, { value: problem.value ?? '' })}</td>
              </tr>
            ))}
          </tbody>
          {more(plan.problems, 2)}
        </Table>
      ) : null}

      {nothing ? <p className="rounded-lg bg-muted px-3 py-2 text-sm">{t('nothing')}</p> : null}
      {saveError ? (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {t(`error_${saveError}`)}
        </p>
      ) : null}

      <form action={saveAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="rows" value={state.rows} />
        <Submit
          pending={t('saving')}
          disabled={nothing || blocked}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50"
          data-testid="import-confirm"
        >
          {t('confirm', { added: plan.newItems.length, updated: plan.updatedItems.length })}
        </Submit>
        <button type="button" onClick={onOther} className="rounded-lg border px-4 py-2 text-sm font-semibold hover:bg-muted">
          {t('otherFile')}
        </button>
      </form>
    </section>
  );
}

function Table({
  title,
  hint,
  testId,
  tone,
  children,
}: {
  title: string;
  hint?: string;
  testId: string;
  tone?: 'warn';
  children: React.ReactNode;
}) {
  return (
    <div className={`overflow-hidden rounded-2xl border ${tone === 'warn' ? 'border-amber-300' : ''}`} data-testid={testId}>
      <div className={`px-3 py-2 ${tone === 'warn' ? 'bg-amber-50' : 'bg-muted/50'}`}>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm [&_td]:border-t [&_td]:px-3 [&_td]:py-1.5 [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-start [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground">
          {children}
        </table>
      </div>
    </div>
  );
}
