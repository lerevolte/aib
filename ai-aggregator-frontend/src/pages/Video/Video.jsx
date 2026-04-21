import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Video as VideoIcon,
  Download,
  Trash2,
  Heart,
  Loader2,
  Sparkles,
  Settings,
  X,
  ChevronDown,
  Play,
  Clock,
  Volume2,
  VolumeX,
  Upload,
  Image as ImageIcon,
  Users,
} from 'lucide-react';
import api from '../../lib/api';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';

/**
 * Вспомогалка: есть ли у модели эта capability
 */
const hasCapability = (model, cap) =>
  Array.isArray(model?.capabilities) && model.capabilities.includes(cap);

/**
 * Вспомогалка: допустимые длительности для модели.
 * Берёт из settings_schema.duration (массив) или из duration_min/max (диапазон).
 */
const getAllowedDurations = (model) => {
  const schema = model?.settings_schema || {};
  if (Array.isArray(schema.duration)) return schema.duration;
  const min = schema.duration_min ?? 2;
  const max = schema.duration_max ?? 10;
  // Генерируем пресеты внутри диапазона
  const presets = [3, 5, 8, 10, 12, 15];
  return presets.filter((d) => d >= min && d <= max);
};

/**
 * Допустимые aspect_ratio для модели
 */
const getAllowedRatios = (model) => {
  const schema = model?.settings_schema || {};
  if (Array.isArray(schema.aspect_ratio)) return schema.aspect_ratio;
  return ['16:9', '9:16', '1:1'];
};

/**
 * Допустимые resolution (только если модель их поддерживает)
 */
const getAllowedResolutions = (model) => {
  const schema = model?.settings_schema || {};
  if (Array.isArray(schema.resolution)) return schema.resolution;
  return null;
};
/**
 * Максимум референсов персонажей для модели.
 * 0 — модель их не поддерживает.
 */
const getMaxReferenceImages = (model) => {
  if (!model) return 0;
  const slug = model.slug || '';

  // Kling 3 принимает до 3 elements
  if (slug.startsWith('kling-3')) return 3;

  // Seedance 2.0 принимает до 9 reference_images
  if (slug === 'seedance-2.0') return 9;

  return 0;
};

export default function Video() {
  const { updateBalance } = useAuthStore();
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState(null);
  const [generations, setGenerations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('generate');
  const [generationMode, setGenerationMode] = useState('text');

  const [sourceImage, setSourceImage] = useState(null);
  const [sourceImagePreview, setSourceImagePreview] = useState(null);
  const fileInputRef = useRef(null);
  // Референсы персонажей: [{ base64, preview, url? }]
  const [referenceImages, setReferenceImages] = useState([]);
  const referenceFileInputRef = useRef(null);
  // Аудио для LipSync (Wan 2.7)
  const [audioFile, setAudioFile] = useState(null); // { base64, preview, name }
  const audioFileInputRef = useRef(null);

  const [prompt, setPrompt] = useState('');
  const [settings, setSettings] = useState({});
  const [estimatedCost, setEstimatedCost] = useState(null);

  // Список параметров текущей модели
  const allowedDurations = useMemo(() => getAllowedDurations(selectedModel), [selectedModel]);
  const allowedRatios = useMemo(() => getAllowedRatios(selectedModel), [selectedModel]);
  const allowedResolutions = useMemo(() => getAllowedResolutions(selectedModel), [selectedModel]);

  const supportsAudio = hasCapability(selectedModel, 'audio_generation');
  const supportsAudioSync = hasCapability(selectedModel, 'audio_sync') || hasCapability(selectedModel, 'lip_sync');
  const supportsReferenceImages = hasCapability(selectedModel, 'reference_images');
  const supportsImageToVideo = hasCapability(selectedModel, 'image_to_video');
  const supportsTextToVideo = hasCapability(selectedModel, 'text_to_video');

  useEffect(() => {
    fetchData();
  }, []);

  // При смене модели — применяем её default_settings и сбрасываем image, если модель не поддерживает i2v
  useEffect(() => {
    if (!selectedModel) return;

    const defaults = selectedModel.default_settings || {};
    // Чистим служебное поле
    const { pricing_mode, ...cleanDefaults } = defaults;
    setSettings(cleanDefaults);

    // Если модель только-i2v — принудительно ставим режим image
    if (supportsImageToVideo && !supportsTextToVideo) {
      setGenerationMode('image');
    }
    setReferenceImages([]);
    setAudioFile(null);
  }, [selectedModel?.slug]);

  // Пересчитываем стоимость при смене модели или настроек
  useEffect(() => {
    if (!selectedModel) return;

    // debounce запрос
    const timer = setTimeout(() => {
      fetchCost();
    }, 300);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedModel?.slug, JSON.stringify(settings)]);

  const fetchData = async () => {
    try {
      const [modelsRes, generationsRes] = await Promise.all([
        api.get('/generations/video-models'),
        api.get('/generations?type=video'),
      ]);

      const videoModels = modelsRes.data.models || [];
      setModels(videoModels);

      if (videoModels.length > 0) {
        setSelectedModel(videoModels[0]);
      }

      const responseData = generationsRes.data;
      let gens = [];
      if (responseData.generations?.data) gens = responseData.generations.data;
      else if (responseData.data) gens = responseData.data;
      else if (Array.isArray(responseData.generations)) gens = responseData.generations;

      gens = gens.filter((g) => g.status === 'completed' && g.result_url);
      setGenerations(gens);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCost = useCallback(async () => {
    if (!selectedModel) return;
    try {
      const res = await api.post(`/models/${selectedModel.slug}/estimate`, {
        settings,
      });
      setEstimatedCost(res.data.estimated_credits);
    } catch (err) {
      setEstimatedCost(null);
    }
  }, [selectedModel, settings]);

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Пожалуйста, выберите изображение');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target.result.split(',')[1];
      setSourceImage(base64);
      setSourceImagePreview(event.target.result);
      setGenerationMode('image');
    };
    reader.readAsDataURL(file);
  };
  const maxReferences = useMemo(() => getMaxReferenceImages(selectedModel), [selectedModel]);

  const handleAddReference = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = maxReferences - referenceImages.length;
    if (remainingSlots <= 0) {
      alert(`Максимум ${maxReferences} референсов для этой модели`);
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);

    filesToProcess.forEach((file) => {
      if (!file.type.startsWith('image/')) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target.result.split(',')[1];
        const preview = event.target.result;
        setReferenceImages((prev) => [...prev, { base64, preview }]);
      };
      reader.readAsDataURL(file);
    });

    // Сброс input, чтобы можно было загрузить тот же файл повторно
    e.target.value = '';
  };

  const removeReference = (idx) => {
    setReferenceImages((prev) => prev.filter((_, i) => i !== idx));
  };
  const handleAudioSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('audio/')) {
      alert('Пожалуйста, выберите аудио-файл (mp3, wav, m4a...)');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target.result.split(',')[1];
      setAudioFile({
        base64,
        preview: event.target.result,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const clearAudio = () => {
    setAudioFile(null);
  };
  const clearSourceImage = () => {
    setSourceImage(null);
    setSourceImagePreview(null);
    if (supportsTextToVideo) setGenerationMode('text');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleGenerate = async () => {
    if (!prompt.trim() || !selectedModel) return;

    // Для моделей только-i2v нужен image
    if (supportsImageToVideo && !supportsTextToVideo && !sourceImage) {
      alert('Эта модель работает только с исходным изображением. Загрузите изображение.');
      return;
    }

    setGenerating(true);
    try {
      const requestSettings = { ...settings };

      if (sourceImage && generationMode === 'image') {
        const uploadResponse = await api.post('/upload-temp-image', {
          image: sourceImage,
        });
        requestSettings.image_url = uploadResponse.data.url;
      }
      // Загружаем референсы персонажей, если есть
      if (referenceImages.length > 0 && maxReferences > 0) {
        const uploads = await Promise.all(
          referenceImages.map((ref) =>
            api.post('/upload-temp-image', { image: ref.base64 })
          )
        );
        requestSettings.reference_images = uploads
          .map((r) => r.data?.url)
          .filter(Boolean);
      }

      // Загружаем аудио для LipSync, если есть
      if (audioFile && supportsAudioSync) {
        const audioUpload = await api.post('/upload-temp-image', {
          image: audioFile.base64,
        });
        if (audioUpload.data?.url) {
          requestSettings.audio_url = audioUpload.data.url;
        }
      }

      const response = await api.post('/generations/video', {
        model_slug: selectedModel.slug,
        prompt: prompt.trim(),
        settings: requestSettings,
      });

      if (response.data.generation) {
        setGenerations((prev) => [response.data.generation, ...prev]);
      }

      const userRes = await api.get('/user');
      updateBalance(userRes.data.user.credit_balance, userRes.data.user.partner_balance);

      setPrompt('');
      clearSourceImage();
      setReferenceImages([]);
      setAudioFile(null);
      setActiveTab('gallery');
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || err.userMessage || 'Ошибка генерации');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Удалить это видео?')) return;
    try {
      await api.delete(`/generations/${id}`);
      setGenerations((prev) => prev.filter((g) => g.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleFavorite = async (id) => {
    try {
      const generation = generations.find((g) => g.id === id);
      await api.put(`/generations/${id}`, { is_favorite: !generation.is_favorite });
      setGenerations((prev) =>
        prev.map((g) => (g.id === id ? { ...g, is_favorite: !g.is_favorite } : g))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownload = (url, filename) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename || 'video.mp4';
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const updateSetting = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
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
      <div className={`flex flex-col h-screen ${settingsOpen ? 'mr-80' : ''} transition-all duration-300`}>
        {/* Header */}
        <header className="border-b border-[var(--border-color)] bg-[var(--bg-primary)] px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">Генерация видео</h1>

              {models.length > 0 && (
                <div className="relative">
                  <select
                    value={selectedModel?.slug || ''}
                    onChange={(e) => {
                      const model = models.find((m) => m.slug === e.target.value);
                      setSelectedModel(model);
                    }}
                    className="input py-2 pr-8 appearance-none cursor-pointer"
                  >
                    {models.map((model) => (
                      <option key={model.slug} value={model.slug}>
                        {model.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none" />
                </div>
              )}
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
                <VideoIcon className="w-4 h-4 mr-2" />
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
              {models.length === 0 ? (
                <div className="card text-center py-12">
                  <VideoIcon className="w-16 h-16 text-[var(--text-muted)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
                    Нет доступных моделей
                  </h3>
                  <p className="text-[var(--text-muted)]">
                    Модели для генерации видео ещё не настроены
                  </p>
                </div>
              ) : (
                <>
                  {/* Model description */}
                  {selectedModel?.description && (
                    <div className="card mb-4">
                      <p className="text-sm text-[var(--text-secondary)]">
                        ℹ️ {selectedModel.description}
                      </p>
                    </div>
                  )}

                  {/* Mode Selection — только если модель поддерживает оба режима */}
                  {supportsTextToVideo && supportsImageToVideo && (
                    <div className="flex gap-2 mb-6">
                      <button
                        onClick={() => {
                          setGenerationMode('text');
                          clearSourceImage();
                        }}
                        className={`flex-1 py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors ${
                          generationMode === 'text'
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)]'
                        }`}
                      >
                        <Sparkles className="w-5 h-5" />
                        Текст → Видео
                      </button>
                      <button
                        onClick={() => setGenerationMode('image')}
                        className={`flex-1 py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors ${
                          generationMode === 'image'
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] border border-[var(--border-color)]'
                        }`}
                      >
                        <ImageIcon className="w-5 h-5" />
                        Изображение → Видео
                      </button>
                    </div>
                  )}

                  {/* Если модель только-i2v, предупреждаем */}
                  {supportsImageToVideo && !supportsTextToVideo && (
                    <div className="card mb-4 bg-blue-500/10 border-blue-500/30">
                      <p className="text-sm text-blue-400">
                        🖼️ Эта модель работает только с исходным изображением. Загрузите изображение ниже.
                      </p>
                    </div>
                  )}

                  {/* Image Upload */}
                  {(generationMode === 'image' || (supportsImageToVideo && !supportsTextToVideo)) && (
                    <div className="card mb-6">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileSelect}
                        className="hidden"
                      />

                      {sourceImagePreview ? (
                        <div className="relative">
                          <img
                            src={sourceImagePreview}
                            alt="Source"
                            className="max-h-64 mx-auto rounded-lg"
                          />
                          <button
                            onClick={clearSourceImage}
                            className="absolute top-2 right-2 p-2 bg-black/50 rounded-lg text-white hover:bg-black/70 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full py-12 border-2 border-dashed border-[var(--border-color)] rounded-xl hover:border-[var(--accent)] transition-colors flex flex-col items-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <Upload className="w-8 h-8" />
                          <span>Загрузить изображение</span>
                          <span className="text-sm">Первый кадр видео</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Prompt Input */}
                  <div className="card mb-6">
                    <label className="block text-sm text-[var(--text-secondary)] mb-2">
                      {generationMode === 'image' ? 'Опишите движение и действия' : 'Опишите видео'}
                    </label>
                    <textarea
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder={
                        generationMode === 'image'
                          ? 'Например: Камера медленно приближается, объект начинает двигаться...'
                          : 'Например: Красивый закат над океаном, волны мягко разбиваются...'
                      }
                      rows={5}
                      className="input resize-none mb-4"
                    />

                    <div className="flex items-center justify-between">
                      <p className="text-sm text-[var(--text-muted)]">
                        {estimatedCost !== null ? (
                          <>
                            ~{estimatedCost} кредитов
                            {settings.duration && ` • ${settings.duration} сек`}
                            {settings.resolution && ` • ${settings.resolution}`}
                            {settings.generate_audio && ' • со звуком'}
                          </>
                        ) : (
                          'Расчёт стоимости...'
                        )}
                      </p>

                      <button
                        onClick={handleGenerate}
                        disabled={!prompt.trim() || generating}
                        className="btn btn-primary flex items-center gap-2"
                      >
                        {generating ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Генерация...
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" />
                            Сгенерировать
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Динамические параметры */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Duration */}
                    {allowedDurations.length > 0 && (
                      <div className="card">
                        <label className="block text-sm text-[var(--text-secondary)] mb-2">
                          <Clock className="w-4 h-4 inline mr-1" />
                          Длительность
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {allowedDurations.map((d) => (
                            <button
                              key={d}
                              onClick={() => updateSetting('duration', d)}
                              className={`flex-1 min-w-[60px] py-2 px-2 rounded-lg text-sm transition-colors ${
                                settings.duration === d
                                  ? 'bg-[var(--accent)] text-white'
                                  : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              {d}с
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Resolution — только если модель поддерживает */}
                    {allowedResolutions && (
                      <div className="card">
                        <label className="block text-sm text-[var(--text-secondary)] mb-2">
                          Качество
                        </label>
                        <div className="flex gap-1">
                          {allowedResolutions.map((r) => (
                            <button
                              key={r}
                              onClick={() => updateSetting('resolution', r)}
                              className={`flex-1 py-2 px-2 rounded-lg text-sm transition-colors ${
                                settings.resolution === r
                                  ? 'bg-[var(--accent)] text-white'
                                  : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Aspect Ratio */}
                    {allowedRatios.length > 0 && (
                      <div className="card col-span-1 md:col-span-2">
                        <label className="block text-sm text-[var(--text-secondary)] mb-2">
                          Соотношение сторон
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {allowedRatios.map((r) => (
                            <button
                              key={r}
                              onClick={() => updateSetting('aspect_ratio', r)}
                              className={`flex-1 min-w-[70px] py-2 px-2 rounded-lg text-sm transition-colors ${
                                settings.aspect_ratio === r
                                  ? 'bg-[var(--accent)] text-white'
                                  : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Audio toggle */}
                    {supportsAudio && (
                      <div className="card">
                        <label className="block text-sm text-[var(--text-secondary)] mb-2">
                          {settings.generate_audio ? (
                            <Volume2 className="w-4 h-4 inline mr-1" />
                          ) : (
                            <VolumeX className="w-4 h-4 inline mr-1" />
                          )}
                          Генерация аудио
                        </label>
                        <button
                          onClick={() => updateSetting('generate_audio', !settings.generate_audio)}
                          className={`w-full py-2 px-3 rounded-lg text-sm transition-colors ${
                            settings.generate_audio
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {settings.generate_audio ? 'Включено' : 'Выключено'}
                        </button>
                      </div>
                    )}

                    {/* LipSync hint — для Wan 2.7 */}
                    {supportsAudioSync && (
                      <div className="card bg-purple-500/10 border-purple-500/30">
                        <p className="text-sm text-purple-400">
                          👄 Эта модель синхронизирует губы под аудио. Откройте «Расширенные настройки» справа и загрузите аудио-файл в поле «Аудио для синхронизации губ».
                        </p>
                      </div>
                    )}

                    {/* Reference images upload — для моделей, поддерживающих референсы */}
                    {maxReferences > 0 && (
                      <div className="card col-span-1 md:col-span-2">
                        {/* Seedance ограничение: reference_images и first_frame взаимоисключающи */}
                        {selectedModel?.slug === 'seedance-2.0' &&
                          generationMode === 'image' &&
                          referenceImages.length > 0 && (
                            <div className="mb-3 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30">
                              <p className="text-sm text-yellow-400">
                                ⚠️ Seedance 2.0 не может использовать одновременно <b>исходное изображение</b> и <b>референсы персонажей</b>.
                                Референсы будут проигнорированы. Выберите режим «Текст → Видео», чтобы их применить.
                              </p>
                            </div>
                          )}
                        <div className="flex items-center justify-between mb-3">
                          <label className="text-sm text-[var(--text-secondary)] flex items-center gap-2">
                            <Users className="w-4 h-4" />
                            Референсы персонажей
                            <span className="text-xs text-[var(--text-muted)]">
                              ({referenceImages.length}/{maxReferences})
                            </span>
                          </label>
                          <input
                            ref={referenceFileInputRef}
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={handleAddReference}
                            className="hidden"
                          />
                          <button
                            onClick={() => referenceFileInputRef.current?.click()}
                            disabled={referenceImages.length >= maxReferences}
                            className="btn btn-secondary text-xs flex items-center gap-1"
                          >
                            <Upload className="w-3 h-3" />
                            Добавить
                          </button>
                        </div>

                        <p className="text-xs text-[var(--text-muted)] mb-3">
                          Загрузите фото персонажей, чтобы модель держала их внешность консистентной. Максимум {maxReferences}.
                        </p>

                        {referenceImages.length > 0 ? (
                          <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                            {referenceImages.map((ref, idx) => (
                              <div key={idx} className="relative group aspect-square">
                                <img
                                  src={ref.preview}
                                  alt={`Референс ${idx + 1}`}
                                  className="w-full h-full object-cover rounded-lg border border-[var(--border-color)]"
                                />
                                <button
                                  onClick={() => removeReference(idx)}
                                  className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-center py-6 border-2 border-dashed border-[var(--border-color)] rounded-lg">
                            <Users className="w-6 h-6 text-[var(--text-muted)] mx-auto mb-2" />
                            <p className="text-xs text-[var(--text-muted)]">
                              Нет референсов. Нажмите «Добавить» для загрузки.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Gallery Tab */
            <div>
              {generations.length === 0 ? (
                <div className="text-center py-16">
                  <VideoIcon className="w-16 h-16 text-[var(--text-muted)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
                    Галерея пуста
                  </h3>
                  <p className="text-[var(--text-muted)] mb-4">Создайте своё первое видео</p>
                  <button onClick={() => setActiveTab('generate')} className="btn btn-primary">
                    Начать генерацию
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {generations.map((gen) => (
                    <div key={gen.id} className="card overflow-hidden">
                      <div className="relative aspect-video bg-black rounded-lg overflow-hidden mb-3">
                        {gen.result_url ? (
                          <video
                            src={gen.result_url}
                            className="w-full h-full object-cover"
                            controls
                            preload="metadata"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Loader2 className="w-8 h-8 animate-spin text-[var(--text-muted)]" />
                          </div>
                        )}
                      </div>

                      <p className="text-sm text-[var(--text-primary)] line-clamp-2 mb-2">
                        {gen.prompt}
                      </p>

                      <div className="flex items-center justify-between">
                        <p className="text-xs text-[var(--text-muted)]">
                          {gen.ai_model?.name} • {parseFloat(gen.credits_used || 0).toFixed(2)} кр.
                        </p>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleToggleFavorite(gen.id)}
                            className={`p-1.5 rounded transition-colors ${
                              gen.is_favorite
                                ? 'text-red-500'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${gen.is_favorite ? 'fill-current' : ''}`} />
                          </button>
                          {gen.result_url && (
                            <button
                              onClick={() => handleDownload(gen.result_url, `video-${gen.id}.mp4`)}
                              className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDelete(gen.id)}
                            className="p-1.5 rounded text-[var(--text-muted)] hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Settings Panel — расширенные настройки */}
      {settingsOpen && (
        <div className="fixed right-0 top-0 h-screen w-80 bg-[var(--bg-secondary)] border-l border-[var(--border-color)] z-40 flex flex-col">
          <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
            <h3 className="font-semibold text-[var(--text-primary)]">Расширенные настройки</h3>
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
                <h4 className="text-sm font-medium text-[var(--text-secondary)] mb-2">Модель</h4>
                <div className="p-3 rounded-lg bg-[var(--bg-tertiary)]">
                  <p className="text-[var(--text-primary)] font-medium">{selectedModel.name}</p>
                  <p className="text-sm text-[var(--text-muted)] mt-1">
                    {selectedModel.description || 'Модель для генерации видео'}
                  </p>
                </div>
              </div>
            )}

            {/* CFG Scale — только если модель его поддерживает (Kling) */}
            {settings.cfg_scale !== undefined && (
              <div>
                <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                  CFG Scale: {settings.cfg_scale}
                </label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={settings.cfg_scale}
                  onChange={(e) => updateSetting('cfg_scale', parseFloat(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Сила следования промпту (0 = свободно, 1 = строго)
                </p>
              </div>
            )}

            {/* Seed — только если модель его поддерживает (Seedance, Wan) */}
            {(selectedModel?.default_settings?.seed !== undefined ||
              hasCapability(selectedModel, 'seed')) && (
              <div>
                <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                  Seed
                </label>
                <input
                  type="number"
                  value={settings.seed ?? 42}
                  onChange={(e) => updateSetting('seed', parseInt(e.target.value))}
                  className="input"
                  placeholder="42"
                />
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Фиксированный seed для воспроизводимых результатов. Используй -1 для случайного.
                </p>
              </div>
            )}

            {/* Audio для LipSync — только если модель поддерживает */}
            {supportsAudioSync && (
              <div>
                <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                  🎤 Аудио для синхронизации губ
                </label>
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleAudioSelect}
                  className="hidden"
                />

                {audioFile ? (
                  <div className="space-y-2">
                    <div className="p-2 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-between">
                      <span className="text-sm text-[var(--text-primary)] truncate">
                        🎵 {audioFile.name}
                      </span>
                      <button
                        onClick={clearAudio}
                        className="p-1 text-[var(--text-muted)] hover:text-red-500 flex-shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <audio src={audioFile.preview} controls className="w-full h-10" />
                  </div>
                ) : (
                  <button
                    onClick={() => audioFileInputRef.current?.click()}
                    className="w-full py-3 border-2 border-dashed border-[var(--border-color)] rounded-lg hover:border-[var(--accent)] transition-colors flex flex-col items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <Upload className="w-5 h-5" />
                    <span className="text-sm">Загрузить аудио</span>
                    <span className="text-xs">mp3, wav, m4a</span>
                  </button>
                )}
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Модель синхронизирует движение губ персонажа с переданной речью.
                </p>
              </div>
            )}

            {/* Negative Prompt — универсальный */}
            <div>
              <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                Негативный промпт
              </label>
              <textarea
                value={settings.negative_prompt || ''}
                onChange={(e) => updateSetting('negative_prompt', e.target.value)}
                placeholder="Что исключить: шум, искажения, размытие..."
                rows={3}
                className="input resize-none text-sm"
              />
            </div>
          </div>

          <div className="p-4 border-t border-[var(--border-color)]">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--text-muted)]">Стоимость:</span>
              <span className="text-[var(--success)] font-semibold">
                {estimatedCost !== null ? `~${estimatedCost} кр.` : '...'}
              </span>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}