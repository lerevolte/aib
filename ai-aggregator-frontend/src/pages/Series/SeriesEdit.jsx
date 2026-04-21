import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  Film, 
  Users, 
  Plus, 
  Trash2, 
  Play,
  Sparkles,
  ChevronRight,
  Loader2,
  ArrowLeft,
  Upload,
  X
} from 'lucide-react';
import api from '../../lib/api';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';

export default function SeriesEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { updateBalance } = useAuthStore();
  
  // Модалка генерации изображения персонажа
  const [showGenerateImageModal, setShowGenerateImageModal] = useState(null);
  const [selectedGenerateModel, setSelectedGenerateModel] = useState(null);
  const [series, setSeries] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [imageModels, setImageModels] = useState([]);
  const [processing, setProcessing] = useState(null);
  
  // Character states
  const [showCharacterModal, setShowCharacterModal] = useState(false);
  const [expandedCharacter, setExpandedCharacter] = useState(null);
  const [voices, setVoices] = useState([]);
  const [showVoiceModal, setShowVoiceModal] = useState(null);
  const [fullscreenImage, setFullscreenImage] = useState(null);
  
  // Episode states
  const [showEpisodeModal, setShowEpisodeModal] = useState(false);

  const fileInputRefs = useRef({});
  
  // Forms
  const [newCharacter, setNewCharacter] = useState({
    name: '',
    description: '',
    appearance: '',
    personality: '',
  });
  const [newEpisode, setNewEpisode] = useState({
    title: '',
    synopsis: '',
  });

  useEffect(() => {
    fetchData();
    fetchVoices();
  }, [id]);

  const fetchVoices = async () => {
    try {
      const response = await api.get('/series/voices');
      setVoices(response.data.voices || []);
    } catch (err) {
      console.error('Failed to fetch voices:', err);
    }
  };

  const fetchData = async () => {
    try {
      const [seriesRes, imageModelsRes] = await Promise.all([
        api.get(`/series/${id}`),
        api.get('/generations/image-models'),
      ]);
      
      setSeries(seriesRes.data.series);
      setImageModels(imageModelsRes.data.models || []);
    } catch (err) {
      console.error(err);
      navigate('/series');
    } finally {
      setLoading(false);
    }
  };

  // === CHARACTERS ===

  const handleCreateCharacter = async (e) => {
    e.preventDefault();
    if (!newCharacter.name.trim()) return;

    setProcessing('character');
    try {
      const response = await api.post(`/series/${id}/characters`, newCharacter);
      setSeries(prev => ({
        ...prev,
        characters: [...(prev.characters || []), response.data.character]
      }));
      setNewCharacter({ name: '', description: '', appearance: '', personality: '' });
      setShowCharacterModal(false);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    } finally {
      setProcessing(null);
    }
  };

  const handleDeleteCharacter = async (characterId) => {
    if (!confirm('Удалить персонажа?')) return;

    try {
      await api.delete(`/series/characters/${characterId}`);
      setSeries(prev => ({
        ...prev,
        characters: prev.characters.filter(c => c.id !== characterId)
      }));
    } catch (err) {
      console.error(err);
    }
  };

  const handleUploadCharacterImage = async (character, file) => {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target.result.split(',')[1];
      
      setProcessing(`char-upload-${character.id}`);
      try {
        const response = await api.post(`/series/characters/${character.id}/upload-image`, {
          image: base64,
        });
        
        setSeries(prev => ({
          ...prev,
          characters: prev.characters.map(c => 
            c.id === character.id ? response.data.character : c
          )
        }));
      } catch (err) {
        alert(err.response?.data?.message || 'Ошибка загрузки');
      } finally {
        setProcessing(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateCharacterImage = async (character, modelSlug) => {
    // Закрываем модалку сразу, чтобы пользователь видел прогресс на карточке
    setShowGenerateImageModal(null);
    setSelectedGenerateModel(null);

    setProcessing(`char-img-${character.id}`);
    try {
      const response = await api.post(`/series/characters/${character.id}/generate-image`, {
        model_slug: modelSlug,
      });
      
      setSeries(prev => ({
        ...prev,
        characters: prev.characters.map(c => 
          c.id === character.id ? response.data.character : c
        )
      }));
      
      updateBalance(response.data.balance);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка генерации изображения');
    } finally {
      setProcessing(null);
    }
  };

  const handleDeleteCharacterImage = async (character, imageIndex) => {
    if (!confirm('Удалить это изображение?')) return;

    try {
      const response = await api.delete(`/series/characters/${character.id}/image`, {
        data: { image_index: imageIndex }
      });
      
      setSeries(prev => ({
        ...prev,
        characters: prev.characters.map(c => 
          c.id === character.id ? response.data.character : c
        )
      }));
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка удаления');
    }
  };

  const handleSetCharacterVoice = async (character, voiceId) => {
    try {
      const response = await api.put(`/series/characters/${character.id}/voice`, {
        voice_id: voiceId,
      });
      
      setSeries(prev => ({
        ...prev,
        characters: prev.characters.map(c => 
          c.id === character.id ? response.data.character : c
        )
      }));
      setShowVoiceModal(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    }
  };

  // === EPISODES ===

  const handleCreateEpisode = async (e) => {
    e.preventDefault();
    if (!newEpisode.title.trim()) return;

    setProcessing('episode');
    try {
      const response = await api.post(`/series/${id}/episodes`, newEpisode);
      setSeries(prev => ({
        ...prev,
        episodes: [...(prev.episodes || []), response.data.episode]
      }));
      setNewEpisode({ title: '', synopsis: '' });
      setShowEpisodeModal(false);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    } finally {
      setProcessing(null);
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
      <div className="h-screen flex flex-col">
        {/* Header */}
        <header className="border-b border-[var(--border-color)] bg-[var(--bg-primary)] px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => navigate('/series')}
                className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                  {series.title}
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  {series.genre} • {series.style}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab('overview')}
                className={`btn ${activeTab === 'overview' ? 'btn-primary' : 'btn-secondary'}`}
              >
                Обзор
              </button>
              <button
                onClick={() => setActiveTab('characters')}
                className={`btn ${activeTab === 'characters' ? 'btn-primary' : 'btn-secondary'}`}
              >
                <Users className="w-4 h-4 mr-2" />
                Персонажи ({series.characters?.length || 0})
              </button>
              <button
                onClick={() => setActiveTab('episodes')}
                className={`btn ${activeTab === 'episodes' ? 'btn-primary' : 'btn-secondary'}`}
              >
                <Film className="w-4 h-4 mr-2" />
                Эпизоды ({series.episodes?.length || 0})
              </button>
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="card">
                <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                  Информация о сериале
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-[var(--text-muted)]">Жанр:</span>
                    <span className="ml-2 text-[var(--text-primary)]">{series.genre || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Стиль:</span>
                    <span className="ml-2 text-[var(--text-primary)]">{series.style || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Формат:</span>
                    <span className="ml-2 text-[var(--text-primary)]">{series.aspect_ratio}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Статус:</span>
                    <span className="ml-2 text-[var(--text-primary)]">{series.status}</span>
                  </div>
                </div>
                {series.description && (
                  <p className="mt-4 text-[var(--text-secondary)]">
                    {series.description}
                  </p>
                )}
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => {
                    setActiveTab('characters');
                    setShowCharacterModal(true);
                  }}
                  className="card hover:border-[var(--accent)] transition-colors text-left"
                >
                  <Users className="w-8 h-8 text-[var(--accent)] mb-2" />
                  <h4 className="font-semibold text-[var(--text-primary)]">Добавить персонажа</h4>
                  <p className="text-sm text-[var(--text-muted)]">Создайте персонажей для вашего сериала</p>
                </button>
                
                <button
                  onClick={() => {
                    setActiveTab('episodes');
                    setShowEpisodeModal(true);
                  }}
                  className="card hover:border-[var(--accent)] transition-colors text-left"
                >
                  <Film className="w-8 h-8 text-[var(--accent)] mb-2" />
                  <h4 className="font-semibold text-[var(--text-primary)]">Добавить эпизод</h4>
                  <p className="text-sm text-[var(--text-muted)]">Создайте новый эпизод сериала</p>
                </button>
              </div>
            </div>
          )}

          {/* Characters Tab */}
          {activeTab === 'characters' && (
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  Персонажи
                </h2>
                <button
                  onClick={() => setShowCharacterModal(true)}
                  className="btn btn-primary flex items-center"
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Добавить персонажа
                </button>
              </div>

              {series.characters?.length === 0 ? (
                <div className="card text-center py-12">
                  <Users className="w-12 h-12 text-[var(--text-muted)] mx-auto mb-4" />
                  <p className="text-[var(--text-muted)]">Персонажи ещё не созданы</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {series.characters?.map((character) => (
                    <div key={character.id} className="card relative overflow-hidden">
                      {/* Generation Overlay */}
                      {processing === `char-img-${character.id}` && (
                        <div className="absolute inset-0 bg-[var(--bg-primary)]/95 backdrop-blur-sm z-10 flex flex-col items-center justify-center p-6 rounded-xl">
                          <Loader2 className="w-10 h-10 animate-spin text-[var(--accent)] mb-4" />
                          <p className="text-[var(--text-primary)] font-semibold mb-1">
                            Создаём изображение...
                          </p>
                          <p className="text-sm text-[var(--text-muted)] text-center">
                            ИИ генерирует портрет персонажа «{character.name}»
                          </p>
                          <p className="text-xs text-[var(--text-muted)] mt-3">
                            Это занимает 10-60 секунд
                          </p>
                        </div>
                      )}

                      {/* Character Images with delete */}
                      <div className="flex gap-2 mb-4 flex-wrap">
                        {character.reference_images?.length > 0 ? (
                          character.reference_images.map((img, idx) => (
                            <div key={idx} className="relative group">
                              <img
                                src={img}
                                alt={character.name}
                                className="w-16 h-16 rounded-lg object-cover cursor-pointer"
                                onClick={() => setFullscreenImage(img)}
                              />
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteCharacterImage(character, idx);
                                }}
                                className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white rounded-full text-xs opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                              >
                                ×
                              </button>
                            </div>
                          ))
                        ) : (
                          <div className="w-16 h-16 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center">
                            <Users className="w-6 h-6 text-[var(--text-muted)]" />
                          </div>
                        )}
                      </div>

                      <h4 className="font-semibold text-[var(--text-primary)]">
                        {character.name}
                      </h4>
                      
                      {/* Description with expand */}
                      {character.description && (
                        <div className="mt-1">
                          <p className={`text-sm text-[var(--text-muted)] ${
                            expandedCharacter !== character.id ? 'line-clamp-2' : ''
                          }`}>
                            {character.description}
                          </p>
                          {character.description.length > 80 && (
                            <button
                              onClick={() => setExpandedCharacter(
                                expandedCharacter === character.id ? null : character.id
                              )}
                              className="text-xs text-[var(--accent)] hover:underline"
                            >
                              {expandedCharacter === character.id ? 'Свернуть' : 'Подробнее'}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Appearance */}
                      {character.appearance && (
                        <div className="mt-2 p-2 rounded bg-[var(--bg-tertiary)]">
                          <p className="text-xs text-[var(--text-muted)] font-medium mb-1">Внешность:</p>
                          <p className={`text-xs text-[var(--text-secondary)] ${
                            expandedCharacter !== character.id ? 'line-clamp-3' : ''
                          }`}>
                            {character.appearance}
                          </p>
                        </div>
                      )}

                      {/* Voice Status */}
                      {character.elevenlabs_voice_id && (
                        <div className="mt-2">
                          <span className="text-xs px-2 py-1 rounded bg-green-500/20 text-green-400">
                            🎤 Голос назначен
                          </span>
                        </div>
                      )}

                      {/* Actions */}
                      <div className="space-y-2 mt-4">
                        {/* Image Actions */}
                        <div className="flex gap-2">
                          <input
                            type="file"
                            accept="image/*"
                            ref={el => fileInputRefs.current[`char-${character.id}`] = el}
                            onChange={(e) => handleUploadCharacterImage(character, e.target.files?.[0])}
                            className="hidden"
                          />
                          <button
                            onClick={() => fileInputRefs.current[`char-${character.id}`]?.click()}
                            disabled={processing === `char-upload-${character.id}`}
                            className="btn btn-secondary text-sm flex-1 flex items-center justify-center"
                            title="Загрузить готовое изображение с компьютера"
                          >
                            {processing === `char-upload-${character.id}` ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <Upload className="w-4 h-4 mr-1" />
                                Загрузить
                              </>
                            )}
                          </button>

                          <button
                            onClick={() => {
                              setShowGenerateImageModal(character);
                              setSelectedGenerateModel(imageModels[0]?.slug || null);
                            }}
                            disabled={processing === `char-img-${character.id}`}
                            className="btn btn-primary text-sm flex-1 flex items-center justify-center"
                            title="Сгенерировать изображение с помощью ИИ на основе описания внешности"
                          >
                            {processing === `char-img-${character.id}` ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <Sparkles className="w-4 h-4 mr-1" />
                                Создать через ИИ
                              </>
                            )}
                          </button>
                        </div>

                        {/* Voice Selection */}
                        <button
                          onClick={() => setShowVoiceModal(character)}
                          className="btn btn-secondary text-sm w-full flex items-center justify-center"
                        >
                          🎤 {character.elevenlabs_voice_id ? 'Сменить голос' : 'Выбрать голос'}
                        </button>

                        {/* Delete */}
                        <button
                          onClick={() => handleDeleteCharacter(character.id)}
                          className="btn btn-secondary text-sm w-full text-red-500 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4 mr-1" />
                          Удалить
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Episodes Tab */}
          {activeTab === 'episodes' && (
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  Эпизоды
                </h2>
                <button
                  onClick={() => setShowEpisodeModal(true)}
                  className="btn btn-primary flex items-center"
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Добавить эпизод
                </button>
              </div>

              {series.episodes?.length === 0 ? (
                <div className="card text-center py-12">
                  <Film className="w-12 h-12 text-[var(--text-muted)] mx-auto mb-4" />
                  <p className="text-[var(--text-muted)]">Эпизоды ещё не созданы</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {series.episodes?.map((episode) => (
                    <div 
                      key={episode.id} 
                      className="card flex items-center justify-between cursor-pointer hover:border-[var(--accent)] transition-colors"
                      onClick={() => navigate(`/series/${id}/episodes/${episode.id}`)}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center text-[var(--accent)] font-bold">
                          {episode.episode_number}
                        </div>
                        <div>
                          <h4 className="font-semibold text-[var(--text-primary)]">
                            {episode.title}
                          </h4>
                          <p className="text-sm text-[var(--text-muted)]">
                            {episode.scenes?.length || 0} сцен • {episode.status}
                          </p>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        {episode.final_video_url && (
                          
                          <a  href={episode.final_video_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="btn btn-secondary text-sm flex items-center"
                          >
                            <Play className="w-4 h-4 mr-1" />
                            Смотреть
                          </a>
                        )}
                        <ChevronRight className="w-5 h-5 text-[var(--text-muted)]" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Character Modal */}
        {showCharacterModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-[var(--bg-secondary)] rounded-2xl w-full max-w-lg border border-[var(--border-color)]">
              <div className="p-6 border-b border-[var(--border-color)] flex items-center justify-between">
                <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                  Новый персонаж
                </h2>
                <button onClick={() => setShowCharacterModal(false)} className="text-[var(--text-muted)]">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateCharacter} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">Имя *</label>
                  <input
                    type="text"
                    value={newCharacter.name}
                    onChange={(e) => setNewCharacter({ ...newCharacter, name: e.target.value })}
                    className="input"
                    placeholder="Имя персонажа"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">Описание</label>
                  <textarea
                    value={newCharacter.description}
                    onChange={(e) => setNewCharacter({ ...newCharacter, description: e.target.value })}
                    className="input resize-none"
                    rows={2}
                    placeholder="Кто этот персонаж..."
                  />
                </div>

                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">
                    Внешность (для генерации изображений)
                  </label>
                  <textarea
                    value={newCharacter.appearance}
                    onChange={(e) => setNewCharacter({ ...newCharacter, appearance: e.target.value })}
                    className="input resize-none"
                    rows={3}
                    placeholder="Высокий мужчина, 30 лет, короткие чёрные волосы..."
                  />
                </div>

                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">Характер</label>
                  <textarea
                    value={newCharacter.personality}
                    onChange={(e) => setNewCharacter({ ...newCharacter, personality: e.target.value })}
                    className="input resize-none"
                    rows={2}
                    placeholder="Спокойный, рассудительный..."
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowCharacterModal(false)}
                    className="btn btn-secondary flex-1"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={processing === 'character' || !newCharacter.name.trim()}
                    className="btn btn-primary flex-1"
                  >
                    {processing === 'character' ? 'Создание...' : 'Создать'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Voice Modal */}
        {showVoiceModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-[var(--bg-secondary)] rounded-2xl w-full max-w-lg border border-[var(--border-color)] max-h-[80vh] overflow-hidden">
              <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
                <h3 className="font-semibold text-[var(--text-primary)]">
                  Выбор голоса для {showVoiceModal.name}
                </h3>
                <button onClick={() => setShowVoiceModal(null)} className="text-[var(--text-muted)]">
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-4 overflow-y-auto max-h-[60vh]">
                <div className="grid gap-2">
                  {voices.map(voice => (
                    <button
                      key={voice.voice_id}
                      onClick={() => handleSetCharacterVoice(showVoiceModal, voice.voice_id)}
                      className={`p-3 rounded-lg text-left transition-colors ${
                        showVoiceModal.elevenlabs_voice_id === voice.voice_id
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-tertiary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="font-medium">{voice.name}</div>
                      <div className="text-sm opacity-70">
                        {voice.labels?.gender} • {voice.labels?.age} • {voice.labels?.accent}
                      </div>
                      {voice.preview_url && (
                        <audio 
                          src={voice.preview_url} 
                          controls 
                          className="mt-2 w-full h-8"
                          onClick={(e) => e.stopPropagation()}
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Episode Modal */}
        {showEpisodeModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-[var(--bg-secondary)] rounded-2xl w-full max-w-lg border border-[var(--border-color)]">
              <div className="p-6 border-b border-[var(--border-color)] flex items-center justify-between">
                <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                  Новый эпизод
                </h2>
                <button onClick={() => setShowEpisodeModal(false)} className="text-[var(--text-muted)]">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateEpisode} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">
                    Название эпизода *
                  </label>
                  <input
                    type="text"
                    value={newEpisode.title}
                    onChange={(e) => setNewEpisode({ ...newEpisode, title: e.target.value })}
                    className="input"
                    placeholder="Название эпизода"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">
                    Синопсис
                  </label>
                  <textarea
                    value={newEpisode.synopsis}
                    onChange={(e) => setNewEpisode({ ...newEpisode, synopsis: e.target.value })}
                    className="input resize-none"
                    rows={4}
                    placeholder="Краткое описание..."
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowEpisodeModal(false)}
                    className="btn btn-secondary flex-1"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={processing === 'episode' || !newEpisode.title.trim()}
                    className="btn btn-primary flex-1"
                  >
                    {processing === 'episode' ? 'Создание...' : 'Создать'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Fullscreen Image Modal */}
        {fullscreenImage && (
          <div 
            className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4 cursor-pointer"
            onClick={() => setFullscreenImage(null)}
          >
            <button 
              className="absolute top-4 right-4 text-white hover:text-gray-300"
              onClick={() => setFullscreenImage(null)}
            >
              <X className="w-8 h-8" />
            </button>
            <img 
              src={fullscreenImage} 
              alt="" 
              className="max-w-full max-h-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
        {/* Generate Image Modal */}
        {showGenerateImageModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-[var(--bg-secondary)] rounded-2xl w-full max-w-lg border border-[var(--border-color)] max-h-[85vh] overflow-hidden flex flex-col">
              <div className="p-6 border-b border-[var(--border-color)] flex items-center justify-between flex-shrink-0">
                <div>
                  <h2 className="text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-[var(--accent)]" />
                    Генерация изображения
                  </h2>
                  <p className="text-sm text-[var(--text-muted)] mt-1">
                    Персонаж: <span className="text-[var(--text-primary)] font-medium">{showGenerateImageModal.name}</span>
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowGenerateImageModal(null);
                    setSelectedGenerateModel(null);
                  }}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto flex-1">
                {/* Описание внешности (или предупреждение, если его нет) */}
                {showGenerateImageModal.appearance ? (
                  <div className="mb-5 p-3 rounded-lg bg-[var(--bg-tertiary)]">
                    <p className="text-xs text-[var(--text-muted)] font-medium mb-1">
                      Описание внешности, которое будет использовано:
                    </p>
                    <p className="text-sm text-[var(--text-secondary)]">
                      {showGenerateImageModal.appearance}
                    </p>
                  </div>
                ) : (
                  <div className="mb-5 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30">
                    <p className="text-sm text-yellow-500">
                      ⚠️ У персонажа не заполнено описание внешности. Изображение будет сгенерировано только по имени — результат может быть неожиданным.
                    </p>
                  </div>
                )}

                <label className="block text-sm font-medium text-[var(--text-secondary)] mb-3">
                  Выберите модель ИИ:
                </label>

                <div className="space-y-2">
                  {imageModels.map((model) => {
                    const price = ((model.price_per_generation || 0) * (model.markup_multiplier || 1.5)).toFixed(2);
                    const isSelected = selectedGenerateModel === model.slug;

                    return (
                      <label
                        key={model.slug}
                        className={`block p-4 rounded-lg border cursor-pointer transition-all ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                            : 'border-[var(--border-color)] bg-[var(--bg-tertiary)] hover:border-[var(--accent)]/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="gen_model"
                          value={model.slug}
                          checked={isSelected}
                          onChange={() => setSelectedGenerateModel(model.slug)}
                          className="sr-only"
                        />
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-[var(--text-primary)]">
                              {model.name}
                            </div>
                            {model.description && (
                              <p className="text-xs text-[var(--text-muted)] mt-1 line-clamp-2">
                                {model.description}
                              </p>
                            )}
                          </div>
                          <div className="text-sm text-[var(--success)] font-semibold whitespace-nowrap">
                            ~{price} кр.
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {imageModels.length === 0 && (
                  <p className="text-center text-[var(--text-muted)] py-8">
                    Нет доступных моделей для генерации изображений.
                  </p>
                )}
              </div>

              <div className="p-6 border-t border-[var(--border-color)] flex gap-3 flex-shrink-0">
                <button
                  onClick={() => {
                    setShowGenerateImageModal(null);
                    setSelectedGenerateModel(null);
                  }}
                  className="btn btn-secondary flex-1"
                >
                  Отмена
                </button>
                <button
                  onClick={() => handleGenerateCharacterImage(showGenerateImageModal, selectedGenerateModel)}
                  disabled={!selectedGenerateModel}
                  className="btn btn-primary flex-1 flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  Сгенерировать
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}