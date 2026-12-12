import { AlertTriangle } from 'lucide-react';
import { useFinance } from '../../context/useFinance.js';
import { useLanguage } from '../../context/useLanguage.js';
import { formatMoney } from '../../utils/formatMoney.js';

export default function BudgetAlerts() {
  const { data } = useFinance();
  const { t } = useLanguage();
  const budgetAlerts = data.budgetAlerts || [];

  if (!budgetAlerts.length) return null;

  return (
    <section className="budget-alert-list" aria-label={t('budget.alertsTitle')}>
      {budgetAlerts.map((alert) => (
        <article className={`budget-alert ${alert.over ? 'is-over' : ''}`} key={alert.id}>
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>{alert.name}</strong>
            <p>
              {alert.over
                ? t('budget.alertOver', {
                    percent: alert.percent,
                    over: formatMoney(alert.spent - alert.budget),
                  })
                : t('budget.alertNear', {
                    percent: alert.percent,
                    threshold: alert.threshold,
                    left: formatMoney(alert.budget - alert.spent),
                  })}
            </p>
          </div>
        </article>
      ))}
    </section>
  );
}
