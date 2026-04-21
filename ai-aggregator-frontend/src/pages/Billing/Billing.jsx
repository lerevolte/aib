import { useState, useEffect } from 'react';
import { CreditCard, Zap, Check, History, TrendingUp, Loader2 } from 'lucide-react';
import api from '../../lib/api';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';

export default function Billing() {
  const { user, fetchUser } = useAuthStore();
  const [plans, setPlans] = useState([]);
  const [packages, setPackages] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [currentSubscription, setCurrentSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('plans');
  const [processing, setProcessing] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [plansRes, packagesRes, billingRes, historyRes] = await Promise.all([
        api.get('/plans'),
        api.get('/credit-packages'),
        api.get('/billing/subscription'),
        api.get('/billing/history'),
      ]);

      setPlans(plansRes.data.plans || []);
      setPackages(packagesRes.data.packages || []);
      setCurrentSubscription(billingRes.data.subscription);
      setTransactions(historyRes.data.transactions?.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSubscribe = async (plan) => {
    setProcessing(`plan-${plan.id}`);
    
    try {
      // Используем plan.id вместо plan.slug
      const response = await api.post(`/subscribe/${plan.id}`, {
        payment_provider: 'robokassa',
      });
      
      // Если есть URL оплаты — перенаправляем
      if (response.data.payment_url) {
        window.location.href = response.data.payment_url;
        return;
      }
      
      // Если тариф активирован сразу или запланирован
      if (response.data.message) {
        alert(response.data.message);
      }
      
      // Обновляем данные
      await fetchUser();
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    } finally {
      setProcessing(null);
    }
  };

  const handlePurchase = async (pkg) => {
    setProcessing(`pkg-${pkg.id}`);
    try {
      const response = await api.post(`/purchase-credits/${pkg.id}`, {
        payment_provider: 'robokassa',
      });
      
      window.location.href = response.data.payment_url;
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка создания платежа');
    } finally {
      setProcessing(null);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('ru-RU', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getTransactionColor = (type) => {
    switch (type) {
      case 'credit_purchase':
      case 'subscription_payment':
      case 'referral_bonus':
        return 'text-green-500';
      case 'credit_usage':
        return 'text-red-500';
      default:
        return 'text-[var(--text-secondary)]';
    }
  };

  const getTransactionLabel = (type) => {
    switch (type) {
      case 'credit_purchase': return 'Покупка кредитов';
      case 'subscription_payment': return 'Оплата подписки';
      case 'credit_usage': return 'Использование';
      case 'referral_bonus': return 'Реферальный бонус';
      case 'admin_adjustment': return 'Корректировка';
      default: return type;
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-[calc(100vh-200px)]">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--accent)]" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-6xl mx-auto p-6">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-[var(--text-primary)] mb-2">
            Биллинг
          </h1>
          <p className="text-[var(--text-muted)]">
            Управляйте подпиской и пополняйте баланс
          </p>
        </div>

        {/* Balance Card */}
        <div className="card mb-8 bg-gradient-to-r from-indigo-600 to-purple-600 border-0">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-indigo-200 text-sm">Текущий баланс</p>
              <p className="text-3xl font-bold text-white mt-1">
                {parseFloat(user?.credit_balance || 0).toFixed(2)} кредитов
              </p>
              {currentSubscription && (
                <div className="mt-2">
                  <p className="text-indigo-200 text-sm">
                    Тариф: {currentSubscription.plan?.name}
                  </p>
                  {currentSubscription.ends_at && (
                    <p className="text-indigo-300 text-xs">
                      до {new Date(currentSubscription.ends_at).toLocaleDateString('ru-RU')}
                    </p>
                  )}
                  {currentSubscription.scheduled_plan && (
                    <p className="text-yellow-300 text-xs mt-1">
                      ⏳ Переход на "{currentSubscription.scheduled_plan.name}" запланирован
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center">
              <Zap className="w-8 h-8 text-white" />
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('plans')}
            className={`btn ${activeTab === 'plans' ? 'btn-primary' : 'btn-secondary'} flex items-center`}
          >
            <CreditCard className="w-4 h-4 mr-2" />
            Тарифы
          </button>
          <button
            onClick={() => setActiveTab('packages')}
            className={`btn ${activeTab === 'packages' ? 'btn-primary' : 'btn-secondary'} flex items-center`}
          >
            <TrendingUp className="w-4 h-4 mr-2" />
            Пакеты кредитов
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`btn ${activeTab === 'history' ? 'btn-primary' : 'btn-secondary'} flex items-center`}
          >
            <History className="w-4 h-4 mr-2" />
            История
          </button>
        </div>

        {/* Plans */}
        {activeTab === 'plans' && (
          <div className="grid md:grid-cols-3 gap-6">
            {plans.map((plan) => {
              const isCurrentPlan = currentSubscription?.plan?.id === plan.id;
              const isScheduledPlan = currentSubscription?.scheduled_plan_id === plan.id;
              const isFree = plan.price <= 0;
              
              return (
                <div
                  key={plan.id}
                  className={`card relative ${isCurrentPlan ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/20' : ''} ${isScheduledPlan ? 'border-yellow-500' : ''}`}
                >
                  {isCurrentPlan && (
                    <div className="absolute -top-3 left-4 px-3 py-1 bg-[var(--accent)] text-white text-xs font-medium rounded-full">
                      Текущий план
                    </div>
                  )}
                  {isScheduledPlan && !isCurrentPlan && (
                    <div className="absolute -top-3 left-4 px-3 py-1 bg-yellow-500 text-white text-xs font-medium rounded-full">
                      Запланирован
                    </div>
                  )}
                  
                  <h3 className="text-xl font-bold text-[var(--text-primary)] mb-2">
                    {plan.name}
                  </h3>
                  
                  <div className="mb-4">
                    <span className="text-3xl font-bold text-[var(--text-primary)]">
                      {isFree ? 'Бесплатно' : `${plan.price} ₽`}
                    </span>
                    {!isFree && (
                      <span className="text-[var(--text-muted)]">
                        /{plan.billing_period === 'monthly' ? 'мес' : 'год'}
                      </span>
                    )}
                  </div>

                  <p className="text-[var(--text-secondary)] mb-4">
                    {plan.credits?.toLocaleString() || 0} кредитов
                    {plan.billing_period === 'monthly' && ' в месяц'}
                  </p>

                  {plan.features && plan.features.length > 0 && (
                    <ul className="space-y-2 mb-6">
                      {plan.features.map((feature, idx) => (
                        <li key={idx} className="flex items-center text-sm text-[var(--text-secondary)]">
                          <Check className="w-4 h-4 text-green-500 mr-2 flex-shrink-0" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                  )}

                  <button
                    onClick={() => handleSubscribe(plan)}
                    disabled={isCurrentPlan || isScheduledPlan || processing === `plan-${plan.id}`}
                    className={`btn w-full flex items-center justify-center ${
                      isCurrentPlan || isScheduledPlan ? 'btn-secondary' : 'btn-primary'
                    }`}
                  >
                    {processing === `plan-${plan.id}` ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : isCurrentPlan ? (
                      'Активен'
                    ) : isScheduledPlan ? (
                      'Запланирован'
                    ) : isFree ? (
                      'Выбрать'
                    ) : (
                      'Подписаться'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Credit Packages */}
        {activeTab === 'packages' && (
          <div className="grid md:grid-cols-3 gap-6">
            {packages.map((pkg) => (
              <div key={pkg.id} className={`card ${pkg.is_popular ? 'border-[var(--accent)]' : ''}`}>
                {pkg.is_popular && (
                  <div className="absolute -top-3 left-4 px-3 py-1 bg-[var(--accent)] text-white text-xs font-medium rounded-full">
                    Популярный
                  </div>
                )}
                
                <h3 className="text-xl font-bold text-[var(--text-primary)] mb-2">
                  {pkg.name}
                </h3>
                
                <div className="mb-4">
                  <span className="text-3xl font-bold text-[var(--text-primary)]">
                    {pkg.price} ₽
                  </span>
                </div>

                <div className="mb-6">
                  <p className="text-[var(--text-secondary)]">
                    {pkg.credits?.toLocaleString()} кредитов
                  </p>
                  {pkg.bonus_credits > 0 && (
                    <p className="text-green-500 text-sm">
                      +{pkg.bonus_credits.toLocaleString()} бонусных
                    </p>
                  )}
                </div>

                <button
                  onClick={() => handlePurchase(pkg)}
                  disabled={processing === `pkg-${pkg.id}`}
                  className="btn btn-primary w-full flex items-center justify-center"
                >
                  {processing === `pkg-${pkg.id}` ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    'Купить'
                  )}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* History */}
        {activeTab === 'history' && (
          <div className="card">
            {transactions.length === 0 ? (
              <div className="text-center py-8 text-[var(--text-muted)]">
                История транзакций пуста
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-color)]">
                {transactions.map((tx) => (
                  <div key={tx.id} className="py-4 flex items-center justify-between">
                    <div>
                      <p className="text-[var(--text-primary)] font-medium">
                        {getTransactionLabel(tx.type)}
                      </p>
                      <p className="text-sm text-[var(--text-muted)]">
                        {formatDate(tx.created_at)}
                      </p>
                      {tx.description && (
                        <p className="text-sm text-[var(--text-muted)]">
                          {tx.description}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className={`font-semibold ${getTransactionColor(tx.type)}`}>
                        {tx.amount >= 0 ? '+' : ''}{parseFloat(tx.amount).toFixed(2)}
                      </p>
                      <p className="text-sm text-[var(--text-muted)]">
                        Баланс: {parseFloat(tx.balance_after).toFixed(2)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Payment Info */}
        <div className="mt-8 p-4 rounded-xl bg-[var(--bg-tertiary)] text-center">
          <p className="text-sm text-[var(--text-muted)]">
            🔒 Безопасная оплата через Robokassa. Принимаем карты Visa, MasterCard, МИР, СБП.
          </p>
        </div>
      </div>
    </Layout>
  );
}