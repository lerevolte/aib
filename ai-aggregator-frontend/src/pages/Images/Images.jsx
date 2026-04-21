import { useState, useEffect, useRef } from 'react';
import { 
  Image as ImageIcon, 
  Download, 
  Trash2, 
  Heart,
  Loader2,
  Sparkles,
  Settings,
  X,
  ChevronDown,
  Upload,
  Pencil
} from 'lucide-react';
import api from '../../lib/api';
import { resizeImageToBase64 } from '../../utils/imageResize';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';

export default function Images() {
  const { updateBalance } = useAuthStore();
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState(null);
  const [generations, setGenerations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('generate');
  const [editMode, setEditMode] = useState(false);
  const [editImage, setEditImage] = useState(null);
  const [editImagePreview, setEditImagePreview] = useState(null);
  
  const fileInputRef = useRef(null);
  
  const [prompt, setPrompt] = useState('');
  const [settings, setSettings] = useState({
    aspect_ratio: '1:1',
  });

  const aspectRatios = [
    { value: '1:1', label: '1:1 (Квадрат)' },
    { value: '16:9', label: '16:9 (Широкий)' },
    { value: '9:16', label: '9:16 (Вертикальный)' },
    { value: '4:3', label: '4:3' },
    { value: '3:4', label: '3:4' },
    { value: '3:2', label: '3:2' },
    { value: '2:3', label: '2:3' },
  ];

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      // ФАЗА 1: модели — быстро, маленький payload
      const modelsRes = await api.get('/generations/image-models');
      const imageModels = modelsRes.data.models || [];
      setModels(imageModels);
      
      if (imageModels.length > 0) {
        setSelectedModel(imageModels[0]);
      }
      
      // Убираем главный лоадер — пользователь уже видит форму генерации
      setLoading(false);
      
      // ФАЗА 2: галерея — грузим в фоне, лимит 20 штук
      const generationsRes = await api.get('/generations?type=image&per_page=20');
      
      let gens = [];
      if (generationsRes.data.data) {
        gens = generationsRes.data.data;
      } else if (generationsRes.data.generations?.data) {
        gens = generationsRes.data.generations.data;
      } else if (Array.isArray(generationsRes.data.generations)) {
        gens = generationsRes.data.generations;
      }
      
      gens = gens.filter(g => g.status === 'completed' && g.result_url);
      setGenerations(gens);
      
    } catch (err) {
      console.error('Fetch error:', err);
      setLoading(false);
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim() || !selectedModel) return;
    
    setGenerating(true);
    try {
      let response;
      
      if (editMode && editImage) {
        // Редактирование изображения
        response = await api.post('/generations/edit', {
          model_slug: selectedModel.slug,
          prompt: prompt.trim(),
          image: editImage,
          settings: settings,
        });
      } else {
        // Генерация нового изображения
        response = await api.post('/generations/image', {
          model_slug: selectedModel.slug,
          prompt: prompt.trim(),
          settings: settings,
        });
      }
      
      console.log('Generation response:', response.data);
      
      if (response.data.generation) {
        setGenerations(prev => [response.data.generation, ...prev]);
      }
      
      const userRes = await api.get('/user');
      updateBalance(userRes.data.user.credit_balance, userRes.data.user.partner_balance);
      
      setPrompt('');
      setEditMode(false);
      setEditImage(null);
      setEditImagePreview(null);
      setActiveTab('gallery');
      
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Ошибка генерации');
    } finally {
      setGenerating(false);
    }
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Пожалуйста, выберите изображение');
      return;
    }

    try {
      // Ресайзим до 2048px — модели всё равно не используют больше
      const dataUrl = await resizeImageToBase64(file, {
        maxWidth: 2048,
        maxHeight: 2048,
        quality: 0.9,
      });

      // Лог для отладки (можешь убрать позже)
      const originalKb = Math.round(file.size / 1024);
      const resizedKb = Math.round((dataUrl.length * 0.75) / 1024);
      console.log(`🖼️ Ресайз: ${originalKb}KB → ~${resizedKb}KB`);

      // dataUrl = "data:image/jpeg;base64,/9j/4AAQSk..."
      const base64 = dataUrl.split(',')[1];

      setEditImage(base64);
      setEditImagePreview(dataUrl);
      setEditMode(true);
    } catch (err) {
      console.error('Resize error:', err);
      alert('Не удалось обработать изображение');
    }
  };

  const handleEditFromGallery = async (generation) => {
    try {
      // Fetch картинки из галереи как blob
      const res = await fetch(generation.result_url);
      const blob = await res.blob();

      // Оборачиваем в File, чтобы передать в resizeImageToBase64
      const file = new File([blob], 'gallery-image.jpg', { type: blob.type });

      // Ресайзим
      const dataUrl = await resizeImageToBase64(file, {
        maxWidth: 2048,
        maxHeight: 2048,
        quality: 0.9,
      });

      const base64 = dataUrl.split(',')[1];

      setEditImage(base64);
      setEditImagePreview(dataUrl);
      setEditMode(true);
      setActiveTab('generate');
      setPrompt('');
    } catch (err) {
      console.error(err);
      alert('Не удалось загрузить изображение для редактирования');
    }
  };

  const cancelEdit = () => {
    setEditMode(false);
    setEditImage(null);
    setEditImagePreview(null);
  };

  const handleDelete = async (id) => {
    if (!confirm('Удалить это изображение?')) return;
    
    try {
      await api.delete(`/generations/${id}`);
      setGenerations(prev => prev.filter(g => g.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleFavorite = async (id) => {
    try {
      const generation = generations.find(g => g.id === id);
      await api.put(`/generations/${id}`, {
        is_favorite: !generation.is_favorite
      });
      
      setGenerations(prev => prev.map(g => 
        g.id === id ? { ...g, is_favorite: !g.is_favorite } : g
      ));
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownload = (url, filename) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename || 'image.png';
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Проверяем, поддерживает ли модель редактирование
  const supportsEditing = selectedModel?.capabilities?.includes('image_editing');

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
      <div className={`flex flex-col h-screen ${settingsOpen ? 'mr-80' : ''} transition-all duration-300`}>
        {/* Header */}
        <header className="border-b border-[var(--border-color)] bg-[var(--bg-primary)] px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                {editMode ? 'Редактирование изображения' : 'Генерация изображений'}
              </h1>
              
              {/* Model Selector */}
              <div className="relative">
                <select
                  value={selectedModel?.slug || ''}
                  onChange={(e) => {
                    const model = models.find(m => m.slug === e.target.value);
                    setSelectedModel(model);
                  }}
                  className="input py-2 pr-8 appearance-none cursor-pointer"
                >
                  {models.map((model) => (
                    <option key={model.slug} value={model.slug}>
                      {model.name} {model.capabilities?.includes('image_editing') ? '✏️' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none" />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab('generate')}
                className={`btn ${activeTab === 'generate' ? 'btn-primary' : 'btn-secondary'}`}
              >
                <Sparkles className="w-4 h-4 mr-2" />
                Генерация
              </button>
              <button
                onClick={() => setActiveTab('gallery')}
                className={`btn ${activeTab === 'gallery' ? 'btn-primary' : 'btn-secondary'}`}
              >
                <ImageIcon className="w-4 h-4 mr-2" />
                Галерея ({generations.length})
              </button>
              
              <button
                onClick={() => setSettingsOpen(!settingsOpen)}
                className={`p-2 rounded-lg transition-colors ${
                  settingsOpen 
                    ? 'bg-[var(--accent)] text-white' 
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'generate' ? (
            <div className="max-w-4xl mx-auto">
              {/* Edit Mode - Image Preview */}
              {editMode && editImagePreview && (
                <div className="card mb-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                      Исходное изображение
                    </h3>
                    <button
                      onClick={cancelEdit}
                      className="btn btn-secondary text-sm"
                    >
                      <X className="w-4 h-4 mr-1" />
                      Отменить редактирование
                    </button>
                  </div>
                  <div className="flex justify-center">
                    <img
                      src={editImagePreview}
                      alt="Edit preview"
                      className="max-h-64 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* Upload for Edit */}
              {!editMode && (
                <div className="card mb-6">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-8 border-2 border-dashed border-[var(--border-color)] rounded-xl hover:border-[var(--accent)] transition-colors flex flex-col items-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <Upload className="w-8 h-8" />
                    <span>Загрузить изображение для редактирования</span>
                    <span className="text-sm">или создайте новое изображение ниже</span>
                  </button>
                </div>
              )}

              {/* Prompt Input */}
              <div className="card mb-6">
                <label className="block text-sm text-[var(--text-secondary)] mb-2">
                  {editMode ? 'Опишите изменения' : 'Опишите изображение'}
                </label>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={editMode 
                    ? "Например: Сделай фон более ярким, добавь солнце..." 
                    : "Например: Красивый закат над горами в стиле импрессионизма..."
                  }
                  rows={4}
                  className="input resize-none mb-4"
                />
                
                <div className="flex items-center justify-between">
                  <p className="text-sm text-[var(--text-muted)]">
                    Модель: {selectedModel?.name} • 
                    ~{((selectedModel?.price_per_generation || 0) * (selectedModel?.markup_multiplier || 1.5)).toFixed(3)} кредитов
                  </p>
                  
                  <button
                    onClick={handleGenerate}
                    disabled={!prompt.trim() || generating}
                    className="btn btn-primary flex items-center gap-2"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {editMode ? 'Редактирование...' : 'Генерация...'}
                      </>
                    ) : (
                      <>
                        {editMode ? <Pencil className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                        {editMode ? 'Применить изменения' : 'Сгенерировать'}
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Aspect Ratio Settings */}
              <div className="card mb-6">
                <label className="block text-sm text-[var(--text-secondary)] mb-3">
                  Соотношение сторон
                </label>
                <div className="flex flex-wrap gap-2">
                  {aspectRatios.map((ratio) => (
                    <button
                      key={ratio.value}
                      onClick={() => setSettings({ ...settings, aspect_ratio: ratio.value })}
                      className={`px-4 py-2 rounded-lg transition-colors ${
                        settings.aspect_ratio === ratio.value
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {ratio.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Recent Generations */}
              {generations.length > 0 && (
                <div className="mt-8">
                  <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                    Последние генерации
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {generations.slice(0, 4).map((gen) => (
                      <div
                        key={gen.id}
                        className="relative group aspect-square rounded-xl overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                      >
                        {gen.result_url ? (
                          <img
                            src={gen.result_url}
                            alt={gen.prompt}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 className="w-6 h-6 animate-spin text-[var(--text-muted)]" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Gallery Tab */
            <div>
              {generations.length === 0 ? (
                <div className="text-center py-16">
                  <ImageIcon className="w-16 h-16 text-[var(--text-muted)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
                    Галерея пуста
                  </h3>
                  <p className="text-[var(--text-muted)] mb-4">
                    Создайте своё первое изображение
                  </p>
                  <button
                    onClick={() => setActiveTab('generate')}
                    className="btn btn-primary"
                  >
                    Начать генерацию
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {generations.map((gen) => (
                    <div
                      key={gen.id}
                      className="relative group rounded-xl overflow-hidden bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                    >
                      <div className="aspect-square">
                        {gen.result_url ? (
                          <img
                            src={gen.result_url}
                            alt={gen.prompt}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 className="w-6 h-6 animate-spin text-[var(--text-muted)]" />
                          </div>
                        )}
                      </div>

                      {/* Overlay */}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-3">
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => handleToggleFavorite(gen.id)}
                            className={`p-2 rounded-lg transition-colors ${
                              gen.is_favorite 
                                ? 'bg-red-500 text-white' 
                                : 'bg-white/20 text-white hover:bg-white/30'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${gen.is_favorite ? 'fill-current' : ''}`} />
                          </button>
                          {gen.result_url && (
                            <>
                              <button
                                onClick={() => handleEditFromGallery(gen)}
                                className="p-2 rounded-lg bg-white/20 text-white hover:bg-white/30 transition-colors"
                                title="Редактировать"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDownload(gen.result_url, `image-${gen.id}.png`)}
                                className="p-2 rounded-lg bg-white/20 text-white hover:bg-white/30 transition-colors"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => handleDelete(gen.id)}
                            className="p-2 rounded-lg bg-white/20 text-white hover:bg-red-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div>
                          <p className="text-white text-sm line-clamp-2">
                            {gen.prompt}
                          </p>
                          <p className="text-white/60 text-xs mt-1">
                            {gen.ai_model?.name} • {parseFloat(gen.credits_used || 0).toFixed(3)} кр.
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Settings Panel */}
      {settingsOpen && (
        <div className="fixed right-0 top-0 h-screen w-80 bg-[var(--bg-secondary)] border-l border-[var(--border-color)] z-40 flex flex-col">
          <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
            <h3 className="font-semibold text-[var(--text-primary)]">
              Настройки
            </h3>
            <button
              onClick={() => setSettingsOpen(false)}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {selectedModel && (
              <div>
                <h4 className="text-sm font-medium text-[var(--text-secondary)] mb-2">
                  Текущая модель
                </h4>
                <div className="p-3 rounded-lg bg-[var(--bg-tertiary)]">
                  <p className="text-[var(--text-primary)] font-medium">
                    {selectedModel.name}
                  </p>
                  <p className="text-sm text-[var(--text-muted)] mt-1">
                    {selectedModel.description || 'Модель для генерации изображений'}
                  </p>
                  {selectedModel.capabilities?.includes('image_editing') && (
                    <p className="text-sm text-[var(--success)] mt-2">
                      ✓ Поддерживает редактирование
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Aspect Ratio */}
            <div>
              <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                Соотношение сторон
              </label>
              {aspectRatios.map((ratio) => (
                <label
                  key={ratio.value}
                  className={`flex items-center p-3 rounded-lg mb-2 cursor-pointer transition-colors ${
                    settings.aspect_ratio === ratio.value
                      ? 'bg-[var(--accent)]/20 border border-[var(--accent)]'
                      : 'bg-[var(--bg-tertiary)] border border-transparent hover:border-[var(--border-color)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="aspect_ratio"
                    value={ratio.value}
                    checked={settings.aspect_ratio === ratio.value}
                    onChange={(e) => setSettings({ ...settings, aspect_ratio: e.target.value })}
                    className="sr-only"
                  />
                  <span className="text-[var(--text-primary)]">{ratio.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="p-4 border-t border-[var(--border-color)]">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--text-muted)]">Примерная стоимость:</span>
              <span className="text-[var(--success)] font-semibold">
                ~{((selectedModel?.price_per_generation || 0.003) * (selectedModel?.markup_multiplier || 1.5)).toFixed(3)} кр.
              </span>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}