import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  Film, 
  Plus, 
  Trash2, 
  Users, 
  Play,
  MoreVertical,
  Loader2
} from 'lucide-react';
import api from '../../lib/api';
import Layout from '../../components/Layout/Layout';

export default function SeriesList() {
  const [seriesList, setSeriesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newSeries, setNewSeries] = useState({
    title: '',
    description: '',
    genre: '',
    style: 'anime',
    aspect_ratio: '16:9',
  });
  const navigate = useNavigate();

  const styles = [
    { value: 'anime', label: 'Аниме' },
    { value: 'realistic', label: 'Реалистичный' },
    { value: 'cartoon', label: 'Мультфильм' },
    { value: '3d', label: '3D Анимация' },
    { value: 'pixel', label: 'Пиксель-арт' },
    { value: 'watercolor', label: 'Акварель' },
  ];

  const genres = [
    'Драма', 'Комедия', 'Фантастика', 'Фэнтези', 'Триллер', 
    'Романтика', 'Приключения', 'Детектив', 'Ужасы', 'Боевик'
  ];

  useEffect(() => {
    fetchSeries();
  }, []);

  const fetchSeries = async () => {
    try {
      const response = await api.get('/series');
      setSeriesList(response.data.series?.data || response.data.series || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newSeries.title.trim()) return;

    setCreating(true);
    try {
      const response = await api.post('/series', newSeries);
      navigate(`/series/${response.data.series.id}`);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Ошибка создания');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Удалить этот сериал и все его данные?')) return;

    try {
      await api.delete(`/series/${id}`);
      setSeriesList(prev => prev.filter(s => s.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  const getStatusBadge = (status) => {
    const styles = {
      draft: 'bg-gray-500/20 text-gray-400',
      in_progress: 'bg-yellow-500/20 text-yellow-400',
      completed: 'bg-green-500/20 text-green-400',
    };
    const labels = {
      draft: 'Черновик',
      in_progress: 'В работе',
      completed: 'Завершён',
    };
    return (
      <span className={`px-2 py-1 rounded text-xs ${styles[status] || styles.draft}`}>
        {labels[status] || status}
      </span>
    );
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
      <div className="p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              AI Сериалы
            </h1>
            <p className="text-[var(--text-muted)] mt-1">
              Создавайте анимационные сериалы с помощью AI
            </p>
          </div>
          <button onClick={() => navigate('/series/create')} className="btn btn-primary">
            <Plus className="w-4 h-4 mr-2" />
            Создать сериал
          </button>
        </div>

        {/* Series Grid */}
        {seriesList.length === 0 ? (
          <div className="card text-center py-16">
            <Film className="w-16 h-16 text-[var(--text-muted)] mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
              Нет сериалов
            </h3>
            <p className="text-[var(--text-muted)] mb-6">
              Создайте свой первый AI-сериал
            </p>
            <button onClick={() => navigate('/series/create')} className="btn btn-primary">
              <Plus className="w-4 h-4 mr-2" />
              Создать сериал
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {seriesList.map((series) => (
              <div key={series.id} className="card group relative overflow-hidden">
                {/* Cover */}
                <div className="aspect-video bg-gradient-to-br from-indigo-600 to-purple-700 rounded-lg mb-4 flex items-center justify-center relative overflow-hidden">
                  {series.cover_image ? (
                    <img 
                      src={series.cover_image} 
                      alt={series.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Film className="w-12 h-12 text-white/50" />
                  )}
                  
                  {/* Hover Overlay */}
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <Link
                      to={`/series/${series.id}`}
                      className="btn btn-primary"
                    >
                      <Play className="w-4 h-4 mr-2" />
                      Открыть
                    </Link>
                  </div>
                </div>

                {/* Info */}
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <Link 
                      to={`/series/${series.id}`}
                      className="text-lg font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] truncate block"
                    >
                      {series.title}
                    </Link>
                    <div className="flex items-center gap-2 mt-1 text-sm text-[var(--text-muted)]">
                      {series.genre && <span>{series.genre}</span>}
                      {series.style && <span>• {series.style}</span>}
                    </div>
                  </div>
                  
                  <button
                    onClick={() => handleDelete(series.id)}
                    className="p-2 text-[var(--text-muted)] hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Stats */}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-[var(--border-color)]">
                  <div className="flex items-center gap-4 text-sm text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <Users className="w-4 h-4" />
                      {series.characters_count || 0}
                    </span>
                    <span className="flex items-center gap-1">
                      <Film className="w-4 h-4" />
                      {series.episodes_count || 0} эп.
                    </span>
                  </div>
                  {getStatusBadge(series.status)}
                </div>
              </div>
            ))}
          </div>
        )}

      
      </div>
    </Layout>
  );
}