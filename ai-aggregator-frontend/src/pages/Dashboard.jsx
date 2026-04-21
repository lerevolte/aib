import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Image, CreditCard, Users, ArrowRight } from 'lucide-react';
import api from '../lib/api';
import useAuthStore from '../store/authStore';
import Layout from '../components/Layout/Layout';

export default function Dashboard() {
  const { user } = useAuthStore();
  const [stats, setStats] = useState(null);
  const [recentChats, setRecentChats] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [chatsRes, billingRes] = await Promise.all([
          api.get('/chats?per_page=5'),
          api.get('/billing/balance'),
        ]);
        setRecentChats(chatsRes.data.data || []);
        setStats(billingRes.data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const quickActions = [
    { name: 'Новый чат', icon: MessageSquare, href: '/chat', color: 'bg-indigo-500' },
    { name: 'Генерация изображений', icon: Image, href: '/images', color: 'bg-purple-500' },
    { name: 'Пополнить баланс', icon: CreditCard, href: '/billing', color: 'bg-green-500' },
    { name: 'Партнёрская программа', icon: Users, href: '/referral', color: 'bg-orange-500' },
  ];

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-8">
        {/* Welcome */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Привет, {user?.name}! 👋
          </h1>
          <p className="text-gray-600 mt-1">
            Добро пожаловать в AI Aggregator
          </p>
        </div>

        {/* Balance Card */}
        <div className="card bg-gradient-to-r from-indigo-500 to-purple-600 text-white">
          <div className="flex justify-between items-center">
            <div>
              <p className="text-indigo-100">Ваш баланс</p>
              <p className="text-3xl font-bold mt-1">
                {parseFloat(stats?.credit_balance || 0).toFixed(2)} кредитов
              </p>
              {stats?.current_plan && (
                <p className="text-indigo-100 mt-2">
                  Тариф: {stats.current_plan.name}
                </p>
              )}
            </div>
            <Link to="/billing" className="btn bg-white text-indigo-600 hover:bg-indigo-50">
              Пополнить
            </Link>
          </div>
        </div>

        {/* Quick Actions */}
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Быстрые действия</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {quickActions.map((action) => (
              <Link
                key={action.name}
                to={action.href}
                className="card hover:shadow-md transition-shadow flex flex-col items-center text-center p-6"
              >
                <div className={`${action.color} p-3 rounded-full text-white mb-3`}>
                  <action.icon className="w-6 h-6" />
                </div>
                <span className="text-sm font-medium text-gray-900">{action.name}</span>
              </Link>
            ))}
          </div>
        </div>

        {/* Recent Chats */}
        <div>
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Последние чаты</h2>
            <Link to="/chat" className="text-indigo-600 hover:text-indigo-500 text-sm flex items-center">
              Все чаты <ArrowRight className="w-4 h-4 ml-1" />
            </Link>
          </div>
          
          {recentChats.length > 0 ? (
            <div className="card divide-y divide-gray-100">
              {recentChats.map((chat) => (
                <Link
                  key={chat.id}
                  to={`/chat/${chat.id}`}
                  className="flex items-center justify-between py-3 hover:bg-gray-50 -mx-6 px-6 first:-mt-3 last:-mb-3"
                >
                  <div>
                    <p className="font-medium text-gray-900">
                      {chat.title || 'Новый чат'}
                    </p>
                    <p className="text-sm text-gray-500">
                      {chat.ai_model?.name}
                    </p>
                  </div>
                  <span className="text-xs text-gray-400">
                    {new Date(chat.updated_at).toLocaleDateString('ru-RU')}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="card text-center py-8">
              <MessageSquare className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">У вас пока нет чатов</p>
              <Link to="/chat" className="btn btn-primary mt-4">
                Начать чат
              </Link>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}