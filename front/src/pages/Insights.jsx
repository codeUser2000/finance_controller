import { useMemo, useState } from 'react';
import { useFinance } from '../context/useFinance.js';
import { useLanguage } from '../context/useLanguage.js';
import { formatMoney } from '../utils/formatMoney.js';
import { isInPeriod, listMonthOptions, parseLocalDate } from '../utils/dates.js';

function previousMonth(month, year) {
  return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
}

function periodTransactions(transactions, month, year, dayLimit) {
  return transactions.filter((transaction) => {
    if (!isInPeriod(transaction.occurredAt, month, year)) return false;
    return !dayLimit || parseLocalDate(transaction.occurredAt).getDate() <= dayLimit;
  });
}

function totals(transactions) {
  const income = transactions.filter((item) => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
  const expenses = transactions.filter((item) => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
  return { income, expenses, net: income - expenses, savingRate: income ? ((income - expenses) / income) * 100 : 0 };
}

function Metric({ label, value, previousValue, format, t }) {
  const delta = value - previousValue;
  const percent = previousValue ? Math.round(Math.abs(delta / previousValue) * 100) : null;
  const change = Math.abs(delta) < 0.01 ? t('insights.unchanged') : `${delta > 0 ? '+' : '−'}${percent === null ? format(Math.abs(delta)) : `${percent}%`} ${delta > 0 ? t('insights.more') : t('insights.less')}`;
  return <div className="insight-metric"><span className="stat-label">{label}</span><strong className="stat-value">{format(value)}</strong><span className="insight-comparison">{change}</span></div>;
}

export default function Insights() {
  const { data } = useFinance();
  const { t, locale } = useLanguage();
  const monthOptions = listMonthOptions(data.transactions, { month: data.budgetMonth, year: data.budgetYear }, locale);
  const [monthKey, setMonthKey] = useState(`${data.budgetYear}-${data.budgetMonth}`);
  const [year, month] = monthKey.split('-').map(Number);
  const prior = previousMonth(month, year);
  const today = new Date();
  const isCurrent = month === today.getMonth() + 1 && year === today.getFullYear();
  const dayLimit = isCurrent ? today.getDate() : new Date(year, month, 0).getDate();
  const priorDayLimit = Math.min(dayLimit, new Date(prior.year, prior.month, 0).getDate());

  const currentItems = useMemo(() => periodTransactions(data.transactions, month, year, dayLimit), [data.transactions, month, year, dayLimit]);
  const previousItems = useMemo(() => periodTransactions(data.transactions, prior.month, prior.year, priorDayLimit), [data.transactions, prior.month, prior.year, priorDayLimit]);
  const current = totals(currentItems);
  const previous = totals(previousItems);
  const categories = data.categories
    .filter((category) => category.type === 'expense')
    .map((category) => ({
      id: category.id,
      name: category.name,
      current: currentItems.filter((item) => item.type === 'expense' && Number(item.categoryId) === Number(category.id)).reduce((sum, item) => sum + item.amount, 0),
      previous: previousItems.filter((item) => item.type === 'expense' && Number(item.categoryId) === Number(category.id)).reduce((sum, item) => sum + item.amount, 0),
    }))
    .filter((category) => category.current || category.previous)
    .sort((a, b) => b.current - a.current)
    .slice(0, 8);
  const maxCategoryValue = Math.max(1, ...categories.flatMap((category) => [category.current, category.previous]));

  return (
    <>
      <header className="page-header">
        <h1 className="page-title">{t('insights.title')}</h1>
        <p className="page-subtitle">{t('insights.subtitle')}</p>
      </header>
      <label className="form-field insights-month">
        <span className="form-label">{t('insights.month')}</span>
        <select value={monthKey} onChange={(event) => setMonthKey(event.target.value)}>
          {monthOptions.map((option) => <option key={`${option.year}-${option.month}`} value={`${option.year}-${option.month}`}>{option.label}</option>)}
        </select>
      </label>
      <p className="insight-note">{t('insights.comparedWith')}</p>
      <section className="insight-metrics">
        <Metric label={t('insights.income')} value={current.income} previousValue={previous.income} format={formatMoney} t={t} />
        <Metric label={t('insights.expenses')} value={current.expenses} previousValue={previous.expenses} format={formatMoney} t={t} />
        <Metric label={t('insights.net')} value={current.net} previousValue={previous.net} format={formatMoney} t={t} />
        <Metric label={t('insights.savingRate')} value={current.savingRate} previousValue={previous.savingRate} format={(value) => `${value.toFixed(1)}%`} t={t} />
      </section>
      <section className="section">
        <h2 className="section-title">{t('insights.categoryTrends')}</h2>
        {!currentItems.length ? <div className="card empty-copy">{t('insights.noTransactions')}</div> : (
          <div className="card insight-trends">
            {!previousItems.length ? <p className="insight-note">{t('insights.noPrevious')}</p> : null}
            {categories.length ? categories.map((category) => (
              <div className="insight-trend" key={category.id}>
                <div className="insight-trend-label"><strong>{category.name}</strong><span>{formatMoney(category.current)} <small>· {formatMoney(category.previous)}</small></span></div>
                <div className="insight-bars" aria-label={`${category.name}: ${formatMoney(category.current)} current, ${formatMoney(category.previous)} previous`}>
                  <span className="insight-bar insight-bar-current" style={{ width: `${category.current / maxCategoryValue * 100}%` }} />
                  <span className="insight-bar insight-bar-previous" style={{ width: `${category.previous / maxCategoryValue * 100}%` }} />
                </div>
              </div>
            )) : <p className="empty-copy">{t('insights.noTransactions')}</p>}
            <div className="insight-legend"><span className="insight-current-dot" />{t('insights.current')}<span className="insight-previous-dot" />{t('insights.previous')}</div>
          </div>
        )}
      </section>
    </>
  );
}
