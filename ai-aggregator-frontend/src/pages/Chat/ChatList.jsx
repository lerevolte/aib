import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, MessageSquare, Trash2, Star } from 'lucide-react';
import api from '../../lib/api';
import Layout from '../../components/Layout/Layout';

export default function ChatList() {
  const [chats, setChats] = useState([]);
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNewChat, setShowNewChat] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [chatsRes, modelsRes] = await Promise.all([
        api.get('/chats'),
        api.get('/models?category=chat'),
      ]);
      setChats(chatsRes.data.data || []);
      setModels(modelsRes.data.models || []);
      if (modelsRes.data.models?.length > 0) {
        setSelectedModel(modelsRes.data.models[0].slug);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const createChat = async () => {
    if (!selectedModel) return;
    setCreating(true);
    try {
      const response = await api.post('/chats', {
        model_slug: selectedModel,
      });
      navigate(`/chat/${response.data.chat.id}`);
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  };

  const deleteChat = async (chatId, e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm('Удалить этот чат?')) return;
    
    try {
      await api.delete(`/chats/${chatId}`);
      setChats(chats.filter(c => c.id !== chatId));
    } catch (err) {
      console.error(err);
    }
  };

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
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Чаты</h1>
          <button
            onClick={() => setShowNewChat(true)}
            className="btn btn-primary flex items-center"
          >
            <Plus className="w-5 h-5 mr-1" />
            Новый чат
          </button>
        </div>

        {/* Modal создания чата */}
        {showNewChat && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-xl p-6 w-full max-w-md mx-4">
              <h2 className="text-xl font-bold mb-4">Новый чат</h2>
              
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Выберите модель
                </label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="input"
                >
                  {models.map((model) => (
                    <option key={model.slug} value={model.slug}>
                      {model.name} — {model.provider?.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex space-x-3">
                <button
                  onClick={() => setShowNewChat(false)}
                  className="btn btn-secondary flex-1"
                >
                  Отмена
                </button>
                <button
                  onClick={createChat}
                  disabled={creating}
                  className="btn btn-primary flex-1"
                >
                  {creating ? 'Создание...' : 'Создать'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Список чатов */}
        {chats.length > 0 ? (
          <div className="space-y-3">
            {chats.map((chat) => (
              <Link
                key={chat.id}
                to={`/chat/${chat.id}`}
                className="card flex items-center justify-between hover:shadow-md transition-shadow"
              >
                <div className="flex items-center">
                  <div className="bg-indigo-100 p-2 rounded-lg mr-4">
                    <MessageSquare className="w-6 h-6 text-indigo-600" />
                  </div>
                  <div>
                    <h3 className="font-medium text-gray-900">
                      {chat.title || 'Новый чат'}
                    </h3>
                    <p className="text-sm text-gray-500">
                      {chat.ai_model?.name} • {new Date(chat.updated_at).toLocaleDateString('ru-RU')}
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center space-x-2">
                  {chat.is_favorite && (
                    <Star className="w-5 h-5 text-yellow-500 fill-yellow-500" />
                  )}
                  <button
                    onClick={(e) => deleteChat(chat.id, e)}
                    className="p-2 text-gray-400 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card text-center py-12">
            <MessageSquare className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Нет чатов</h3>
            <p className="text-gray-500 mb-4">Создайте первый чат с AI</p>
            <button
              onClick={() => setShowNewChat(true)}
              className="btn btn-primary"
            >
              Создать чат
            </button>
          </div>
        )}
      </div>
    </Layout>
  );
}