import { useState, useEffect } from 'react';
import { Users, Copy, Check, TrendingUp, Wallet, ArrowUpRight, Link as LinkIcon } from 'lucide-react';
import api from '../../lib/api';
import Layout from '../../components/Layout/Layout';

export default function Referral() {
  const [stats, setStats] = useState(null);
  const [referrals, setReferrals] = useState([]);
  const [earnings, setEarnings] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [copied, setCopied] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState('internal_transfer');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [statsRes, referralsRes, earningsRes, withdrawalsRes] = await Promise.all([
        api.get('/referral/stats'),
        api.get('/referral/referrals?level=1'),
        api.get('/referral/earnings'),
        api.get('/referral/withdrawals'),
      ]);

      setStats(statsRes.data);
      setReferrals(referralsRes.data.referrals?.data || []);
      setEarnings(earningsRes.data.earnings?.data || []);
      setWithdrawals(withdrawalsRes.data.withdrawals?.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const copyReferralLink = () => {
    navigator.clipboard.writeText(stats?.referral_link || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!withdrawAmount || parseFloat(withdrawAmount) < 10) {
      alert('Минимальная сумма вывода: $10');
      return;
    }

    setProcessing(true);
    try {
      await api.post('/referral/withdraw', {
        amount: parseFloat(withdrawAmount),
        method: withdrawMethod,
      });
      
      setWithdrawAmount('');
      await fetchData();
      alert('Заявка на вывод создана');
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    } finally {
      setProcessing(false);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('ru-RU', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-[calc(100vh-200px)]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--accent)]"></div>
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
            Партнёрская программа
          </h1>
          <p className="text-[var(--text-muted)]">
            Приглашайте друзей и получайте до 15% от их платежей
          </p>
        </div>

        {/* Referral Link Card */}
        <div className="card mb-6">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <p className="text-sm text-[var(--text-muted)] mb-1">Ваша реферальная ссылка</p>
              <p className="text-[var(--text-primary)] font-mono text-sm break-all">
                {stats?.referral_link}
              </p>
            </div>
            <button
              onClick={copyReferralLink}
              className="btn btn-primary flex items-center gap-2"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Скопировано!' : 'Копировать'}
            </button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--accent)]/20 flex items-center justify-center">
                <Wallet className="w-5 h-5 text-[var(--accent)]" />
              </div>
              <div>
                <p className="text-sm text-[var(--text-muted)]">Баланс</p>
                <p className="text-xl font-bold text-[var(--text-primary)]">
                  ${parseFloat(stats?.partner_balance || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--success)]/20 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-[var(--success)]" />
              </div>
              <div>
                <p className="text-sm text-[var(--text-muted)]">Всего заработано</p>
                <p className="text-xl font-bold text-[var(--text-primary)]">
                  ${parseFloat(stats?.total_earnings || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-purple-500/20 flex items-center justify-center">
                <Users className="w-5 h-5 text-purple-500" />
              </div>
              <div>
                <p className="text-sm text-[var(--text-muted)]">Рефералов</p>
                <p className="text-xl font-bold text-[var(--text-primary)]">
                  {stats?.referrals_count?.total || 0}
                </p>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-orange-500/20 flex items-center justify-center">
                <LinkIcon className="w-5 h-5 text-orange-500" />
              </div>
              <div>
                <p className="text-sm text-[var(--text-muted)]">Оборот</p>
                <p className="text-xl font-bold text-[var(--text-primary)]">
                  ${parseFloat(stats?.total_volume || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Commission Rates */}
        <div className="card mb-8">
          <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
            Ставки комиссий
          </h3>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center p-4 rounded-lg bg-[var(--bg-tertiary)]">
              <p className="text-2xl font-bold text-[var(--success)]">15%</p>
              <p className="text-sm text-[var(--text-muted)]">1 уровень</p>
              <p className="text-xs text-[var(--text-muted)]">
                {stats?.referrals_count?.level_1 || 0} чел.
              </p>
            </div>
            <div className="text-center p-4 rounded-lg bg-[var(--bg-tertiary)]">
              <p className="text-2xl font-bold text-[var(--accent)]">10%</p>
              <p className="text-sm text-[var(--text-muted)]">2 уровень</p>
              <p className="text-xs text-[var(--text-muted)]">
                {stats?.referrals_count?.level_2 || 0} чел.
              </p>
            </div>
            <div className="text-center p-4 rounded-lg bg-[var(--bg-tertiary)]">
              <p className="text-2xl font-bold text-purple-500">5%</p>
              <p className="text-sm text-[var(--text-muted)]">3 уровень</p>
              <p className="text-xs text-[var(--text-muted)]">
                {stats?.referrals_count?.level_3 || 0} чел.
              </p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('overview')}
            className={`btn ${activeTab === 'overview' ? 'btn-primary' : 'btn-secondary'}`}
          >
            Обзор
          </button>
          <button
            onClick={() => setActiveTab('referrals')}
            className={`btn ${activeTab === 'referrals' ? 'btn-primary' : 'btn-secondary'}`}
          >
            Рефералы
          </button>
          <button
            onClick={() => setActiveTab('earnings')}
            className={`btn ${activeTab === 'earnings' ? 'btn-primary' : 'btn-secondary'}`}
          >
            Начисления
          </button>
          <button
            onClick={() => setActiveTab('withdraw')}
            className={`btn ${activeTab === 'withdraw' ? 'btn-primary' : 'btn-secondary'}`}
          >
            Вывод
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <div className="card">
            <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
              Как это работает?
            </h3>
            <div className="space-y-4 text-[var(--text-secondary)]">
              <p>1. Поделитесь своей реферальной ссылкой с друзьями</p>
              <p>2. Когда они зарегистрируются и сделают покупку, вы получите комиссию</p>
              <p>3. Комиссия начисляется с каждого платежа ваших рефералов — навсегда!</p>
              <p>4. Выводите заработанные средства или конвертируйте в кредиты</p>
            </div>
          </div>
        )}

        {activeTab === 'referrals' && (
          <div className="card">
            {referrals.length === 0 ? (
              <div className="text-center py-8 text-[var(--text-muted)]">
                У вас пока нет рефералов
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-color)]">
                {referrals.map((ref, idx) => (
                  <div key={idx} className="py-4 flex items-center justify-between">
                    <div>
                      <p className="text-[var(--text-primary)]">{ref.name}</p>
                      <p className="text-sm text-[var(--text-muted)]">{ref.email}</p>
                    </div>
                    <p className="text-sm text-[var(--text-muted)]">
                      {formatDate(ref.created_at)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'earnings' && (
          <div className="card">
            {earnings.length === 0 ? (
              <div className="text-center py-8 text-[var(--text-muted)]">
                История начислений пуста
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-color)]">
                {earnings.map((earning) => (
                  <div key={earning.id} className="py-4 flex items-center justify-between">
                    <div>
                      <p className="text-[var(--text-primary)]">
                        Уровень {earning.level}
                      </p>
                      <p className="text-sm text-[var(--text-muted)]">
                        {formatDate(earning.created_at)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[var(--success)] font-semibold">
                        +${parseFloat(earning.earned_amount).toFixed(2)}
                      </p>
                      <p className="text-sm text-[var(--text-muted)]">
                        {earning.commission_rate}% от ${parseFloat(earning.payment_amount).toFixed(2)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'withdraw' && (
          <div className="grid md:grid-cols-2 gap-6">
            <div className="card">
              <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                Вывод средств
              </h3>
              <form onSubmit={handleWithdraw} className="space-y-4">
                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">
                    Сумма (мин. $10)
                  </label>
                  <input
                    type="number"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    className="input"
                    placeholder="0.00"
                    min="10"
                    step="0.01"
                  />
                </div>

                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">
                    Способ вывода
                  </label>
                  <select
                    value={withdrawMethod}
                    onChange={(e) => setWithdrawMethod(e.target.value)}
                    className="input"
                  >
                    <option value="internal_transfer">Перевести в кредиты</option>
                    <option value="crypto">Криптовалюта</option>
                    <option value="bank_transfer">Банковский перевод</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={processing}
                  className="btn btn-primary w-full"
                >
                  {processing ? 'Обработка...' : 'Вывести'}
                </button>
              </form>
            </div>

            <div className="card">
              <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                История выводов
              </h3>
              {withdrawals.length === 0 ? (
                <div className="text-center py-8 text-[var(--text-muted)]">
                  История выводов пуста
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-color)]">
                  {withdrawals.map((w) => (
                    <div key={w.id} className="py-3 flex items-center justify-between">
                      <div>
                        <p className="text-[var(--text-primary)]">
                          ${parseFloat(w.amount).toFixed(2)}
                        </p>
                        <p className="text-sm text-[var(--text-muted)]">
                          {formatDate(w.created_at)}
                        </p>
                      </div>
                      <span className={`px-2 py-1 rounded text-xs ${
                        w.status === 'completed' ? 'bg-[var(--success)]/20 text-[var(--success)]' :
                        w.status === 'pending' ? 'bg-yellow-500/20 text-yellow-500' :
                        w.status === 'rejected' ? 'bg-[var(--danger)]/20 text-[var(--danger)]' :
                        'bg-[var(--accent)]/20 text-[var(--accent)]'
                      }`}>
                        {w.status === 'completed' ? 'Выполнено' :
                         w.status === 'pending' ? 'Ожидает' :
                         w.status === 'rejected' ? 'Отклонено' :
                         w.status === 'approved' ? 'Одобрено' : w.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}