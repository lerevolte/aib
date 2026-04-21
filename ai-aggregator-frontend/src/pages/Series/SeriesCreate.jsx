import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Sparkles, 
  Loader2, 
  Film,
  Users,
  ChevronRight,
  Wand2
} from 'lucide-react';
import api from '../../lib/api';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';

export default function SeriesCreate() {
  const navigate = useNavigate();
  const { updateBalance } = useAuthStore();
  
  const [step, setStep] = useState(1); // 1: idea, 2: generating, 3: review concept, 4: characters
  const [chatModels, setChatModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [processing, setProcessing] = useState(false);
  
  const [formData, setFormData] = useState({
    idea: '',
    planned_episodes: 5,
    scenes_per_episode: 5,
    style: 'cinematic realistic',
    aspect_ratio: '16:9',
  });
  
  const [series, setSeries] = useState(null);
  const [concept, setConcept] = useState(null);

  useEffect(() => {
    fetchModels();
  }, []);

  const fetchModels = async () => {
    try {
      const response = await api.get('/models?category=chat');
      setChatModels(response.data.models || []);
      if (response.data.models?.length > 0) {
        setSelectedModel(response.data.models[0].slug);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmitIdea = async (e) => {
    e.preventDefault();
    if (!formData.idea.trim() || !selectedModel) return;

    setProcessing(true);
    setStep(2);

    let createdSeries = null;

    try {
      // 1. Создаём сериал
      const createRes = await api.post('/series', formData);
      createdSeries = createRes.data.series;

      // 2. Генерируем концепт
      const conceptRes = await api.post(`/series/${createdSeries.id}/generate-concept`, {
        model_slug: selectedModel,
      });

      setSeries(conceptRes.data.series);
      setConcept(conceptRes.data.concept);
      updateBalance(conceptRes.data.balance);
      setStep(3);
    } catch (err) {
      // Если это таймаут — бэкенд скорее всего всё-таки создаёт концепт.
      // Опрашиваем сериал и подтягиваем результат.
      if (err.isTimeout && createdSeries) {
        await pollSeriesConcept(createdSeries.id);
        return;
      }

      alert(err.response?.data?.message || err.userMessage || 'Ошибка генерации');
      setStep(1);
    } finally {
      setProcessing(false);
    }
  };

  /**
   * Опрашиваем сериал каждые 5 секунд до 2 минут — ждём, пока бэкенд закончит.
   */
  const pollSeriesConcept = async (seriesId, maxAttempts = 24) => {
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5000));

      try {
        const res = await api.get(`/series/${seriesId}`);
        const s = res.data.series;

        // Концепт готов, если есть персонажи и эпизоды
        if (s.characters?.length > 0 && s.episodes?.length > 0) {
          setSeries(s);
          setConcept(s.concept ? (typeof s.concept === 'string' ? JSON.parse(s.concept) : s.concept) : {});
          setStep(3);
          setProcessing(false);

          // Обновим баланс
          try {
            const userRes = await api.get('/user');
            updateBalance(userRes.data.user.credit_balance, userRes.data.user.partner_balance);
          } catch (_) {}

          return;
        }
      } catch (e) {
        // Игнорируем и пробуем ещё раз
      }
    }

    // Если так и не дождались — возвращаем на шаг 1
    alert('Генерация занимает больше обычного. Проверьте сериал в разделе "Сериалы" через минуту.');
    navigate('/series');
  };

  const handleConfirmAndContinue = async () => {
    try {
      await api.post(`/series/${series.id}/confirm-characters`);
      navigate(`/series/${series.id}`);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    }
  };

  const handleRegenerateEpisodes = async () => {
    if (!confirm('Перегенерировать все эпизоды? Текущие будут удалены.')) return;

    setProcessing(true);
    try {
      const response = await api.post(`/series/${series.id}/regenerate-episodes`, {
        model_slug: selectedModel,
      });
      setSeries(response.data.series);
      updateBalance(response.data.balance);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-4xl mx-auto p-6">
        {/* Progress Steps */}
        <div className="flex items-center justify-center gap-4 mb-8">
          {[
            { num: 1, label: 'Идея' },
            { num: 2, label: 'Генерация' },
            { num: 3, label: 'Обзор' },
          ].map((s, idx) => (
            <div key={s.num} className="flex items-center">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                step >= s.num ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)]'
              }`}>
                {s.num}
              </div>
              <span className={`ml-2 ${step >= s.num ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>
                {s.label}
              </span>
              {idx < 2 && <ChevronRight className="w-5 h-5 mx-4 text-[var(--text-muted)]" />}
            </div>
          ))}
        </div>

        {/* Step 1: Idea Input */}
        {step === 1 && (
          <div className="card">
            <h1 className="text-2xl font-bold text-[var(--text-primary)] mb-2">
              Создание нового сериала
            </h1>
            <p className="text-[var(--text-muted)] mb-6">
              Опишите вашу идею, и AI создаст полный концепт сериала с персонажами и сценарием
            </p>

            <form onSubmit={handleSubmitIdea} className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                  Ваша идея сериала *
                </label>
                <textarea
                  value={formData.idea}
                  onChange={(e) => setFormData({ ...formData, idea: e.target.value })}
                  className="input resize-none"
                  rows={6}
                  placeholder="Например: Драматический сериал о молодой женщине Алине, которая переезжает в большой город чтобы начать новую жизнь. Она устраивается работать в модельное агентство и сталкивается с интригами, конкуренцией и неожиданной любовью..."
                  required
                />
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Чем подробнее описание, тем лучше результат
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                    Количество эпизодов
                  </label>
                  <select
                    value={formData.planned_episodes}
                    onChange={(e) => setFormData({ ...formData, planned_episodes: parseInt(e.target.value) })}
                    className="input"
                  >
                    {[3, 5, 7, 10, 12, 15, 20].map(n => (
                      <option key={n} value={n}>{n} эпизодов</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                    Сцен на эпизод
                  </label>
                  <select
                    value={formData.scenes_per_episode}
                    onChange={(e) => setFormData({ ...formData, scenes_per_episode: parseInt(e.target.value) })}
                    className="input"
                  >
                    {[3, 4, 5, 6, 7, 8, 10, 12].map(n => (
                      <option key={n} value={n}>{n} сцен</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                    AI модель
                  </label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="input"
                  >
                    {chatModels.map(m => (
                      <option key={m.slug} value={m.slug}>{m.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                    Визуальный стиль
                  </label>
                  <select
                    value={formData.style}
                    onChange={(e) => setFormData({ ...formData, style: e.target.value })}
                    className="input"
                  >
                    <optgroup label="Реализм">
                      <option value="cinematic realistic, film grain, dramatic lighting">Кинематографичный реализм</option>
                      <option value="photorealistic, natural lighting, high detail">Фотореализм</option>
                      <option value="noir film style, black and white, high contrast shadows">Нуар</option>
                      <option value="vintage film, 1970s aesthetic, warm colors">Ретро 70-х</option>
                      <option value="documentary style, handheld camera, natural">Документальный</option>
                    </optgroup>
                    <optgroup label="Анимация 2D">
                      <option value="anime style, vibrant colors, expressive characters">Аниме</option>
                      <option value="anime style, Studio Ghibli inspired, soft colors, detailed backgrounds">Аниме (Ghibli)</option>
                      <option value="anime style, shonen action, dynamic poses, speed lines">Аниме (Сёнен)</option>
                      <option value="manhwa style, webtoon, clean lines, pastel colors">Манхва / Webtoon</option>
                      <option value="classic Disney 2D animation style, expressive, colorful">Disney 2D</option>
                      <option value="cartoon network style, bold lines, bright colors">Cartoon Network</option>
                      <option value="adult animation style, Arcane inspired, painterly">Взрослая анимация (Arcane)</option>
                    </optgroup>
                    <optgroup label="Анимация 3D">
                      <option value="3D animation Pixar style, vibrant, detailed, expressive characters">Pixar 3D</option>
                      <option value="3D animation DreamWorks style, stylized, dynamic">DreamWorks 3D</option>
                      <option value="3D animation, realistic rendering, Unreal Engine style">Реалистичный 3D</option>
                      <option value="claymation style, stop motion, textured">Пластилиновая анимация</option>
                    </optgroup>
                    <optgroup label="Стилизация">
                      <option value="comic book style, bold outlines, halftone dots, vibrant">Комикс (Marvel/DC)</option>
                      <option value="graphic novel style, noir, high contrast, detailed">Графический роман</option>
                      <option value="watercolor illustration, soft edges, dreamy">Акварель</option>
                      <option value="oil painting style, textured, classical">Масляная живопись</option>
                      <option value="concept art style, detailed, painterly, epic">Концепт-арт</option>
                    </optgroup>
                    <optgroup label="Фэнтези и Sci-Fi">
                      <option value="high fantasy illustration, magical, ethereal lighting, detailed">Высокое фэнтези</option>
                      <option value="dark fantasy, gothic, moody atmosphere, detailed">Тёмное фэнтези</option>
                      <option value="cyberpunk style, neon lights, rain, futuristic">Киберпанк</option>
                      <option value="sci-fi concept art, futuristic, sleek design">Научная фантастика</option>
                      <option value="steampunk style, Victorian, brass and copper, mechanical">Стимпанк</option>
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
                    Формат видео
                  </label>
                  <select
                    value={formData.aspect_ratio}
                    onChange={(e) => setFormData({ ...formData, aspect_ratio: e.target.value })}
                    className="input"
                  >
                    <option value="16:9">16:9 (Горизонтальный)</option>
                    <option value="9:16">9:16 (Вертикальный)</option>
                    <option value="1:1">1:1 (Квадрат)</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={!formData.idea.trim() || !selectedModel}
                className="btn btn-primary w-full py-3 text-lg flex items-center justify-center"
              >
                <Wand2 className="w-5 h-5 mr-2" />
                Сгенерировать концепт
              </button>
            </form>
          </div>
        )}

        {/* Step 2: Generating */}
        {step === 2 && (
          <div className="card text-center py-16">
            <Loader2 className="w-16 h-16 animate-spin text-[var(--accent)] mx-auto mb-6" />
            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              AI создаёт ваш сериал...
            </h2>
            <p className="text-[var(--text-muted)]">
              Генерируем концепт, персонажей и сценарий {formData.planned_episodes} эпизодов
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-4">
              Это может занять 1-2 минуты
            </p>
          </div>
        )}

        {/* Step 3: Review Concept */}
        {step === 3 && series && concept && (
          <div className="space-y-6">
            {/* Series Info */}
            <div className="card">
              <div className="flex items-start justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-[var(--text-primary)]">
                    {series.title}
                  </h1>
                  <p className="text-[var(--text-muted)] mt-1">
                    {series.genre} • {series.style}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] text-sm">
                  Концепт готов
                </span>
              </div>
              <p className="text-[var(--text-secondary)] mt-4">
                {series.description}
              </p>
              {concept.setting && (
                <p className="text-sm text-[var(--text-muted)] mt-2">
                  📍 {concept.setting}
                </p>
              )}
            </div>

            {/* Characters */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Users className="w-5 h-5" />
                  Персонажи ({series.characters?.length || 0})
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {series.characters?.map((char) => (
                  <div key={char.id} className="p-4 rounded-xl bg-[var(--bg-tertiary)]">
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-full bg-[var(--accent)]/20 flex items-center justify-center text-[var(--accent)] font-bold">
                        {char.name.charAt(0)}
                      </div>
                      <div className="flex-1">
                        <h4 className="font-semibold text-[var(--text-primary)]">{char.name}</h4>
                        <p className="text-sm text-[var(--text-muted)]">{char.description}</p>
                        {char.appearance && (
                          <p className="text-xs text-[var(--text-muted)] mt-2 italic">
                            👤 {char.appearance}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Episodes */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  <Film className="w-5 h-5" />
                  Эпизоды ({series.episodes?.length || 0})
                </h2>
                <button
                  onClick={handleRegenerateEpisodes}
                  disabled={processing}
                  className="btn btn-secondary text-sm flex items-center justify-center"
                >
                  {processing ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Sparkles className="w-4 h-4 mr-1" />}
                  Перегенерировать
                </button>
              </div>
              <div className="space-y-3">
                {series.episodes?.map((ep) => (
                  <div key={ep.id} className="p-4 rounded-xl bg-[var(--bg-tertiary)]">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[var(--accent)] flex items-center justify-center text-white font-bold text-sm">
                        {ep.episode_number}
                      </div>
                      <div className="flex-1">
                        <h4 className="font-semibold text-[var(--text-primary)]">{ep.title}</h4>
                        <p className="text-sm text-[var(--text-muted)]">{ep.synopsis}</p>
                        <p className="text-xs text-[var(--text-muted)] mt-2">
                          📹 {ep.scenes?.length || 0} сцен
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-4">
              <button
                onClick={() => navigate('/series')}
                className="btn btn-secondary flex-1"
              >
                Отмена
              </button>
              <button
                onClick={handleConfirmAndContinue}
                className="btn btn-primary flex-1 flex items-center justify-center"
              >
                Продолжить к персонажам
                <ChevronRight className="w-5 h-5 ml-2" />
              </button>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}