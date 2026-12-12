import { useState } from 'react';
import Modal from '../shared/Modal.jsx';
import { useFinance } from '../../context/useFinance.js';
import { useLanguage } from '../../context/useLanguage.js';
import { useToast } from '../../context/ToastProvider.jsx';

export default function EditBudgetModal({ category, onClose }) {
  if (!category) return null;

  return (
    <EditBudgetForm key={category.id} category={category} onClose={onClose} />
  );
}

function EditBudgetForm({ category, onClose }) {
  const { updateCategoryBudget } = useFinance();
  const { t } = useLanguage();
  const toast = useToast();
  const [budget, setBudget] = useState(category.budget);
  const [alertThreshold, setAlertThreshold] = useState(category.alertThreshold || 80);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    const result = await updateCategoryBudget(category.id, budget, alertThreshold);
    setSaving(false);
    if (result) {
      setError(result);
      return;
    }
    toast.success(t('toast.budgetUpdated'));
    onClose();
  }

  return (
    <Modal title={t('modal.editNamed', { name: category.name })} open onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <label className="form-field">
          <span className="form-label">{t('modal.monthlyBudget')}</span>
          <div className="amount-field">
            <input
              type="number"
              min="0"
              step="100"
              inputMode="numeric"
              required
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
            />
            <span className="amount-suffix">AMD</span>
          </div>
        </label>
        <label className="form-field">
          <span className="form-label">{t('budget.alertThreshold')}</span>
          <div className="amount-field">
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              required
              value={alertThreshold}
              onChange={(event) => setAlertThreshold(event.target.value)}
            />
            <span className="amount-suffix">%</span>
          </div>
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
          {saving ? t('modal.saving') : t('modal.saveBudget')}
        </button>
      </form>
    </Modal>
  );
}
