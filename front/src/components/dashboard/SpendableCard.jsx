import { useFinance } from '../../context/useFinance.js';
import { useLanguage } from '../../context/useLanguage.js';
import { formatMoney, getBudgetTone } from '../../utils/formatMoney.js';
import ProgressBar from '../shared/ProgressBar.jsx';

export default function SpendableCard() {
  const { data, remaining } = useFinance();
  const { t } = useLanguage();
  const tone = getBudgetTone(data.spent, data.spendingBudget);
  const remainingClass = remaining < 0 ? 'amount-danger' : '';
  const categoryGuides = data.categories
    .filter((category) => category.type === 'expense' && category.isActive && category.budgetActive && category.budgetItemId && category.budget > 0)
    .map((category) => ({
      ...category,
      dailyAmount: Math.floor(Math.max(category.budget - category.spent, 0) / Math.max(data.daysRemaining || 1, 1)),
    }))
    .sort((left, right) => right.dailyAmount - left.dailyAmount);

  return (
    <section className="card">
      <p className="spendable-label">{t('dashboard.available')}</p>
      <p className={`spendable-amount amount ${remainingClass}`}>{formatMoney(remaining)}</p>
      <p className="spendable-meta">
        {t('dashboard.spentOf', {
          spent: formatMoney(data.spent),
          total: formatMoney(data.spendingBudget),
        })}
      </p>
      <ProgressBar value={data.spent} max={data.spendingBudget} tone={tone} />
      {data.spendingBudget > 0 ? (
        <div className="daily-guide">
          <div>
            <p className="stat-label">{t('dashboard.dailyGuide')}</p>
            <strong className="daily-guide-amount">{formatMoney(Math.floor(data.dailySpendingGuide || 0))}</strong>
          </div>
          <div className="daily-guide-meta">
            <span>{t('dashboard.daysRemaining', { count: data.daysRemaining || 1 })}</span>
            <span>{t('dashboard.spentToday', { amount: formatMoney(data.todaySpent || 0) })}</span>
          </div>
        </div>
      ) : null}
      {categoryGuides.length ? (
        <div className="daily-category-guide">
          <p className="stat-label">{t('dashboard.dailyGuideByCategory')}</p>
          <div className="daily-category-list">
            {categoryGuides.map((category) => (
              <div className="daily-category-row" key={category.id}>
                <span>{category.name}</span>
                <strong>{formatMoney(category.dailyAmount)}</strong>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
