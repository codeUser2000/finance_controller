import { useRef, useState } from 'react';
import { Download, FileUp } from 'lucide-react';
import { useFinance } from '../../context/useFinance.js';
import { useLanguage } from '../../context/useLanguage.js';
import { useToast } from '../../context/ToastProvider.jsx';
import { parseCsv, stringifyCsv } from '../../utils/csv.js';

const HEADERS = ['date', 'type', 'amount', 'category', 'account', 'to_account', 'note'];

function normalizeName(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function findUniqueByName(items, name) {
  const found = items.filter((item) => normalizeName(item.name) === normalizeName(name));
  return found.length === 1 ? { item: found[0] } : { item: null, ambiguous: found.length > 1 };
}

function toExportRows(transactions) {
  return transactions.map((transaction) => [
    transaction.occurredAt,
    transaction.type,
    transaction.amount,
    transaction.category,
    transaction.accountName,
    transaction.toAccountName,
    transaction.note,
  ]);
}

export default function TransactionCsvTools() {
  const { data, importTransactions } = useFinance();
  const { t } = useLanguage();
  const toast = useToast();
  const inputRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);

  function exportTransactions() {
    const csv = stringifyCsv(HEADERS, toExportRows(data.transactions));
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const parsedRows = parseCsv(await file.text());
      const first = parsedRows[0]?.values || {};
      const required = ['date', 'type', 'amount', 'account'];
      const missing = required.filter((header) => !(header in first));
      if (missing.length) throw new Error(t('transactions.importMissingColumns', { columns: missing.join(', ') }));

      const activeAccounts = data.accounts;
      const activeCategories = data.categories.filter((category) => category.isActive);
      const items = [];
      const errors = [];

      for (const { rowNumber, values } of parsedRows) {
        const type = values.type.trim().toLowerCase();
        const amount = Number(values.amount.trim());
        if (!['expense', 'income', 'transfer'].includes(type)) {
          errors.push({ row: rowNumber, message: t('transactions.importRowType', { row: rowNumber }) });
          continue;
        }
        if (!Number.isFinite(amount) || amount <= 0) {
          errors.push({ row: rowNumber, message: t('transactions.importRowAmount', { row: rowNumber }) });
          continue;
        }
        if (!validDate(values.date.trim())) {
          errors.push({ row: rowNumber, message: t('transactions.importRowDate', { row: rowNumber }) });
          continue;
        }

        const accountMatch = findUniqueByName(activeAccounts, values.account);
        const toAccountName = String(values.to_account || '').trim();
        const categoryName = String(values.category || '').trim();
        const toAccountMatch = toAccountName
          ? findUniqueByName(activeAccounts, values.to_account)
          : { item: null, ambiguous: false };
        const categoryMatch = categoryName
          ? findUniqueByName(activeCategories, categoryName)
          : { item: null, ambiguous: false };

        if (!accountMatch.item || (type === 'transfer' && !toAccountMatch.item)) {
          const ambiguous = accountMatch.ambiguous || toAccountMatch.ambiguous;
          errors.push({
            row: rowNumber,
              message: ambiguous ? t('transactions.importDuplicateName', { row: rowNumber }) : t('transactions.importAccountMissing', { row: rowNumber }),
          });
          continue;
        }
        if ((type === 'expense' && !categoryMatch.item) || (categoryName && !categoryMatch.item)) {
          errors.push({
            row: rowNumber,
            message: categoryMatch.ambiguous
              ? t('transactions.importDuplicateName', { row: rowNumber })
              : t('transactions.importCategoryMissing', { row: rowNumber }),
          });
          continue;
        }
        if (type === 'transfer' && accountMatch.item.id === toAccountMatch.item.id) {
          errors.push({ row: rowNumber, message: t('transactions.importTransferAccounts', { row: rowNumber }) });
          continue;
        }
        if (categoryMatch.item && categoryMatch.item.type !== (type === 'income' ? 'income' : 'expense')) {
          errors.push({ row: rowNumber, message: t('transactions.importCategoryType', { row: rowNumber }) });
          continue;
        }

        items.push({
          type,
          amount,
          occurred_at: values.date.trim(),
          account_id: Number(accountMatch.item.id),
          category_id: categoryMatch.item ? Number(categoryMatch.item.id) : null,
          to_account_id: type === 'transfer' ? Number(toAccountMatch.item.id) : null,
          note: values.note || null,
        });
      }

      if (items.length > 500) {
        throw new Error(t('transactions.importRowsLimit'));
      }
      setPreview({ fileName: file.name, items, errors });
    } catch (error) {
      toast.error(error.message || t('transactions.importFileError'));
    }
  }

  async function handleImport() {
    if (!preview?.items.length) {
      toast.error(t('transactions.importNoValid'));
      return;
    }
    setSaving(true);
    const result = await importTransactions(preview.items);
    setSaving(false);
    if (result?.error) {
      toast.error(result.error);
      return;
    }
    toast.success(t('transactions.importSuccess', {
      created: result.created,
      duplicates: result.skippedDuplicates,
    }));
    setPreview(null);
  }

  return (
    <div className="csv-tools">
      <button type="button" className="btn btn-secondary btn-small" onClick={exportTransactions}>
        <Download size={16} />
        {t('transactions.exportCsv')}
      </button>
      <button type="button" className="btn btn-secondary btn-small" onClick={() => inputRef.current?.click()}>
        <FileUp size={16} />
        {t('transactions.importCsv')}
      </button>
      <input ref={inputRef} className="visually-hidden" type="file" accept=".csv,text/csv" onChange={handleFileChange} />
      {preview ? (
        <section className="card csv-preview">
          <h2 className="section-title">{t('transactions.importPreview')}</h2>
          <p>{preview.fileName}</p>
          <p>{t('transactions.importValid', { count: preview.items.length })}</p>
          {preview.errors.length ? (
            <div className="csv-row-errors">
              <strong>{t('transactions.importInvalid', { count: preview.errors.length })}</strong>
              {preview.errors.slice(0, 8).map((item) => <p key={`${item.row}-${item.message}`}>{item.message}</p>)}
            </div>
          ) : null}
          <div className="page-actions">
            <button type="button" className="btn btn-primary" onClick={handleImport} disabled={saving || !preview.items.length}>
              {saving ? t('modal.saving') : t('transactions.importConfirm')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)} disabled={saving}>
              {t('transactions.importCancel')}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
