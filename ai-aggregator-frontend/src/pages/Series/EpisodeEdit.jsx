import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  Film, 
  Plus, 
  Trash2, 
  Play,
  Image as ImageIcon,
  Video,
  Sparkles,
  Loader2,
  ArrowLeft,
  Wand2,
  ChevronDown,
  ChevronUp,
  Upload,
  X,
  GripVertical,
  Edit3,
  Save,
  Users,
  Mic,
  Music,
  Layers,
  Volume2
} from 'lucide-react';
import api from '../../lib/api';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';

export default function EpisodeEdit() {
  const { id, episodeId } = useParams();
  const navigate = useNavigate();
  const { updateBalance } = useAuthStore();
  
  const [episode, setEpisode] = useState(null);
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [series, setSeries] = useState(null);
  const [loading, setLoading] = useState(true);
  const [imageModels, setImageModels] = useState([]);
  const [chatModels, setChatModels] = useState([]);
  const [videoModels, setVideoModels] = useState([]);
  const [musicStyles, setMusicStyles] = useState([]);

  const [selectedReference, setSelectedReference] = useState({}); // {sceneId: {type: 'scene'|'upload', value: ...}}
  const referenceInputRefs = useRef({});
  
  const [selectedImageModel, setSelectedImageModel] = useState('');
  const [selectedChatModel, setSelectedChatModel] = useState('');
  const [selectedVideoModel, setSelectedVideoModel] = useState('');
  
  const [processing, setProcessing] = useState(null);
  const [expandedScene, setExpandedScene] = useState(null);
  const [editingScene, setEditingScene] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [activeSceneTab, setActiveSceneTab] = useState('visual'); // visual, audio
  
  const [showSceneModal, setShowSceneModal] = useState(false);
  const [newScene, setNewScene] = useState({
    description: '',
    dialogue: '',
    action: '',
    location: '',
    time_of_day: 'day',
    mood: '',
    duration_seconds: 5,
    character_ids: [],
  });

  const [draggedScene, setDraggedScene] = useState(null);
  const [dragOverScene, setDragOverScene] = useState(null);

  const fileInputRefs = useRef({});
  const musicInputRefs = useRef({});

  useEffect(() => {
    fetchData();
  }, [episodeId]);

  const fetchData = async () => {
    try {
      const [episodeRes, imageModelsRes, chatModelsRes, videoModelsRes, musicStylesRes] = await Promise.all([
        api.get(`/series/episodes/${episodeId}`),
        api.get('/generations/image-models'),
        api.get('/models?category=chat'),
        api.get('/generations/video-models'),
        api.get('/series/music-styles').catch(() => ({ data: { styles: [] } })),
      ]);
      
      setEpisode(episodeRes.data.episode);
      setSeries(episodeRes.data.episode.series);
      setImageModels(imageModelsRes.data.models || []);
      setChatModels(chatModelsRes.data.models || []);
      setVideoModels(videoModelsRes.data.models || []);
      setMusicStyles(musicStylesRes.data.styles || []);
      
      if (imageModelsRes.data.models?.length > 0) {
        setSelectedImageModel(imageModelsRes.data.models[0].slug);
      }
      if (chatModelsRes.data.models?.length > 0) {
        setSelectedChatModel(chatModelsRes.data.models[0].slug);
      }
      if (videoModelsRes.data.models?.length > 0) {
        setSelectedVideoModel(videoModelsRes.data.models[0].slug);
      }
    } catch (err) {
      console.error(err);
      navigate(`/series/${id}`);
    } finally {
      setLoading(false);
    }
  };

  // === DRAG AND DROP ===
  const handleDragStart = (e, scene) => {
    setDraggedScene(scene);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, scene) => {
    e.preventDefault();
    if (draggedScene && draggedScene.id !== scene.id) {
      setDragOverScene(scene);
    }
  };

  const handleDragEnd = async () => {
    if (draggedScene && dragOverScene && draggedScene.id !== dragOverScene.id) {
      const scenes = [...episode.scenes];
      const draggedIndex = scenes.findIndex(s => s.id === draggedScene.id);
      const dropIndex = scenes.findIndex(s => s.id === dragOverScene.id);
      
      const [removed] = scenes.splice(draggedIndex, 1);
      scenes.splice(dropIndex, 0, removed);
      
      const reorderedScenes = scenes.map((s, idx) => ({
        ...s,
        scene_number: idx + 1
      }));
      
      setEpisode(prev => ({ ...prev, scenes: reorderedScenes }));
      
      try {
        await api.put(`/series/episodes/${episodeId}/reorder-scenes`, {
          scene_ids: reorderedScenes.map(s => s.id)
        });
      } catch (err) {
        console.error('Failed to reorder:', err);
        fetchData();
      }
    }
    
    setDraggedScene(null);
    setDragOverScene(null);
  };

  // === SCENE EDITING ===
  const startEditingScene = (scene) => {
    setEditingScene(scene.id);
    setEditForm({
      description: scene.description || '',
      dialogue: scene.dialogue || '',
      action: scene.action || '',
      location: scene.location || '',
      time_of_day: scene.time_of_day || 'day',
      mood: scene.mood || '',
      duration_seconds: scene.duration_seconds || 5,
      image_prompt: scene.image_prompt || '',
      video_prompt: scene.video_prompt || '',
    });
  };

  const saveSceneEdit = async (sceneId) => {
    setProcessing(`save-${sceneId}`);
    try {
      const response = await api.put(`/series/scenes/${sceneId}`, editForm);
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === sceneId ? response.data.scene : s)
      }));
      setEditingScene(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка сохранения');
    } finally {
      setProcessing(null);
    }
  };

  // === SCRIPT GENERATION ===
  const handleGenerateScript = async () => {
    if (!selectedChatModel) {
      alert('Выберите модель для генерации сценария');
      return;
    }

    if (episode.scenes?.length > 0) {
      if (!confirm('Это удалит текущие сцены и создаст новые. Продолжить?')) {
        return;
      }
    }

    setProcessing('script');
    try {
      const response = await api.post(`/series/episodes/${episodeId}/generate-script`, {
        model_slug: selectedChatModel,
      });
      
      setEpisode(response.data.episode);
      updateBalance(response.data.balance);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка генерации сценария');
    } finally {
      setProcessing(null);
    }
  };

  // === SCENES CRUD ===
  const handleCreateScene = async (e) => {
    e.preventDefault();
    if (!newScene.description.trim()) return;

    setProcessing('scene');
    try {
      const response = await api.post(`/series/episodes/${episodeId}/scenes`, newScene);
      setEpisode(prev => ({
        ...prev,
        scenes: [...(prev.scenes || []), response.data.scene]
      }));
      setNewScene({
        description: '',
        dialogue: '',
        action: '',
        location: '',
        time_of_day: 'day',
        mood: '',
        duration_seconds: 5,
        character_ids: [],
      });
      setShowSceneModal(false);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка');
    } finally {
      setProcessing(null);
    }
  };

  const handleDeleteScene = async (sceneId) => {
    if (!confirm('Удалить сцену?')) return;

    try {
      await api.delete(`/series/scenes/${sceneId}`);
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.filter(s => s.id !== sceneId)
      }));
      if (expandedScene === sceneId) {
        setExpandedScene(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // === IMAGE GENERATION / UPLOAD ===
  const handleUploadReference = async (scene, file) => {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target.result.split(',')[1];
      const preview = event.target.result;
      
      try {
        const response = await api.post(`/series/scenes/${scene.id}/upload-reference`, {
          image: base64,
        });
        
        setSelectedReference(prev => ({
          ...prev,
          [scene.id]: { type: 'upload', value: response.data.reference_url, preview }
        }));
        
        setEpisode(prev => ({
          ...prev,
          scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
        }));
      } catch (err) {
        alert(err.response?.data?.message || 'Ошибка загрузки референса');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSceneImage = async (scene) => {
    if (!selectedImageModel) {
      alert('Выберите модель для генерации');
      return;
    }

    setProcessing(`scene-img-${scene.id}`);
    try {
      const payload = {
        model_slug: selectedImageModel,
      };

      // Добавляем референс если выбран
      const ref = selectedReference[scene.id];
      if (ref?.type === 'scene') {
        payload.reference_scene_id = ref.value;
      } else if (ref?.type === 'upload') {
        payload.reference_image_url = ref.value;
      }

      const response = await api.post(`/series/scenes/${scene.id}/generate-image`, payload);
      
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
      }));
      updateBalance(response.data.balance);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка генерации');
    } finally {
      setProcessing(null);
    }
  };

  const handleUploadSceneImage = async (scene, file) => {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target.result.split(',')[1];
      
      setProcessing(`scene-upload-${scene.id}`);
      try {
        const response = await api.post(`/series/scenes/${scene.id}/upload-image`, {
          image: base64,
        });
        
        setEpisode(prev => ({
          ...prev,
          scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
        }));
      } catch (err) {
        alert(err.response?.data?.message || 'Ошибка загрузки');
      } finally {
        setProcessing(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSceneVideo = async (scene) => {
    if (!selectedVideoModel) {
      alert('Выберите модель для генерации видео');
      return;
    }

    if (!scene.scene_image_url) {
      alert('Сначала добавьте изображение для сцены');
      return;
    }

    setProcessing(`scene-vid-${scene.id}`);
    try {
      const response = await api.post(`/series/scenes/${scene.id}/generate-video`, {
        model_slug: selectedVideoModel,
        duration: scene.duration_seconds || 5,
      });

      setEpisode((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.id === scene.id ? response.data.scene : s
        ),
      }));
      updateBalance(response.data.balance);
    } catch (err) {
      // Таймаут — видео скорее всего всё ещё генерируется. Опрашиваем.
      if (err.isTimeout) {
        await pollSceneVideo(scene.id);
        return;
      }

      alert(err.response?.data?.message || err.userMessage || 'Ошибка генерации видео');
    } finally {
      setProcessing(null);
    }
  };

  /**
   * Опрос сцены — ждём, пока у неё появится scene_video_url.
   */
  const pollSceneVideo = async (sceneId, maxAttempts = 36) => {
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10000)); // 10 сек

      try {
        const res = await api.get(`/series/episodes/${episodeId}`);
        const updatedScene = res.data.episode.scenes?.find((s) => s.id === sceneId);

        if (updatedScene?.scene_video_url) {
          setEpisode(res.data.episode);

          try {
            const userRes = await api.get('/user');
            updateBalance(userRes.data.user.credit_balance, userRes.data.user.partner_balance);
          } catch (_) {}

          setProcessing(null);
          return;
        }
      } catch (e) {
        // Продолжаем
      }
    }

    alert('Генерация видео занимает больше обычного. Попробуйте обновить страницу через минуту.');
    setProcessing(null);
  };

  // === AUDIO ===
  const handleGenerateVoice = async (scene) => {
    if (!scene.dialogue) {
      alert('Добавьте диалоги в сцену');
      return;
    }

    setProcessing(`scene-voice-${scene.id}`);
    try {
      const response = await api.post(`/series/scenes/${scene.id}/generate-voice`);
      
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
      }));
      updateBalance(response.data.balance);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка генерации озвучки');
    } finally {
      setProcessing(null);
    }
  };

  const handleAddMusic = async (scene, style) => {
    setProcessing(`scene-music-${scene.id}`);
    try {
      const response = await api.post(`/series/scenes/${scene.id}/add-music`, {
        style: style,
      });
      
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
      }));
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка добавления музыки');
    } finally {
      setProcessing(null);
    }
  };

  const handleUploadMusic = async (scene, file) => {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target.result.split(',')[1];
      
      setProcessing(`scene-music-upload-${scene.id}`);
      try {
        const response = await api.post(`/series/scenes/${scene.id}/add-music`, {
          audio: base64,
        });
        
        setEpisode(prev => ({
          ...prev,
          scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
        }));
      } catch (err) {
        alert(err.response?.data?.message || 'Ошибка загрузки музыки');
      } finally {
        setProcessing(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateLipSync = async (scene) => {
    if (!scene.scene_video_url) {
      alert('Сначала сгенерируйте видео');
      return;
    }
    if (!scene.voice_audio_url) {
      alert('Сначала сгенерируйте озвучку');
      return;
    }

    setProcessing(`scene-lipsync-${scene.id}`);
    try {
      const response = await api.post(`/series/scenes/${scene.id}/generate-lipsync`);
      
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
      }));
      updateBalance(response.data.balance);
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка LipSync');
    } finally {
      setProcessing(null);
    }
  };

  const handleBuildFinalScene = async (scene) => {
    if (!scene.scene_video_url && !scene.lipsync_video_url) {
      alert('Сначала сгенерируйте видео');
      return;
    }

    setProcessing(`scene-final-${scene.id}`);
    try {
      const response = await api.post(`/series/scenes/${scene.id}/build-final`);
      
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
      }));
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка сборки');
    } finally {
      setProcessing(null);
    }
  };

  

  // === MERGE ===
  const handleMergeVideos = async () => {
    const scenesWithVideos = episode.scenes?.filter(s => s.final_scene_url || s.scene_video_url) || [];
    if (scenesWithVideos.length === 0) {
      alert('Нет сцен с видео для склеивания');
      return;
    }

    setProcessing('merge');
    try {
      const response = await api.post(`/series/episodes/${episodeId}/merge`);
      setEpisode(response.data.episode);
      alert('Видео успешно склеено!');
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка склеивания');
    } finally {
      setProcessing(null);
    }
  };

  // === CHARACTER TOGGLE ===
  const toggleCharacterInScene = (characterId) => {
    setNewScene(prev => {
      const ids = prev.character_ids || [];
      if (ids.includes(characterId)) {
        return { ...prev, character_ids: ids.filter(id => id !== characterId) };
      } else {
        return { ...prev, character_ids: [...ids, characterId] };
      }
    });
  };

  const handleDeleteSceneImage = async (scene) => {
    if (!confirm('Удалить изображение сцены?')) return;
    
    setProcessing(`delete-img-${scene.id}`);
    try {
      const response = await api.put(`/series/scenes/${scene.id}`, {
        scene_image_url: null,
        image_prompt: null,
      });
      
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
      }));
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка удаления');
    } finally {
      setProcessing(null);
    }
  };

  const handleDeleteSceneVideo = async (scene) => {
    if (!confirm('Удалить видео сцены?')) return;
    
    setProcessing(`delete-vid-${scene.id}`);
    try {
      const response = await api.put(`/series/scenes/${scene.id}`, {
        scene_video_url: null,
        video_prompt: null,
      });
      
      setEpisode(prev => ({
        ...prev,
        scenes: prev.scenes.map(s => s.id === scene.id ? response.data.scene : s)
      }));
    } catch (err) {
      alert(err.response?.data?.message || 'Ошибка удаления');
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

  const scenesWithImages = episode.scenes?.filter(s => s.scene_image_url).length || 0;
  const scenesWithVideos = episode.scenes?.filter(s => s.scene_video_url).length || 0;
  const scenesWithVoice = episode.scenes?.filter(s => s.voice_audio_url).length || 0;
  const scenesWithFinal = episode.scenes?.filter(s => s.final_scene_url).length || 0;
  const totalScenes = episode.scenes?.length || 0;

  return (
    <Layout>
      <div className="h-screen flex flex-col">
        {/* Header */}
        <header className="border-b border-[var(--border-color)] bg-[var(--bg-primary)] px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => navigate(`/series/${id}`)}
                className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                  Эпизод {episode.episode_number}: {episode.title}
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  {series?.title} • {totalScenes} сцен
                </p>
              </div>
            </div>

            {/* Model Selectors */}
            <div className="flex items-center gap-2">
              <select
                value={selectedChatModel}
                onChange={(e) => setSelectedChatModel(e.target.value)}
                className="input py-2 text-sm"
              >
                <option value="">📝 Текст</option>
                {chatModels.map(m => (
                  <option key={m.slug} value={m.slug}>{m.name}</option>
                ))}
              </select>
              
              <select
                value={selectedImageModel}
                onChange={(e) => setSelectedImageModel(e.target.value)}
                className="input py-2 text-sm"
              >
                <option value="">🖼️ Изображения</option>
                {imageModels.map(m => (
                  <option key={m.slug} value={m.slug}>{m.name}</option>
                ))}
              </select>
              
              <select
                value={selectedVideoModel}
                onChange={(e) => setSelectedVideoModel(e.target.value)}
                className="input py-2 text-sm"
              >
                <option value="">🎬 Видео</option>
                {videoModels.map(m => (
                  <option key={m.slug} value={m.slug}>{m.name}</option>
                ))}
              </select>
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-6xl mx-auto space-y-6">
            {/* Progress & Actions */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-[var(--text-primary)]">Прогресс</h3>
                {episode.final_video_url && (
                  <a
                    href={episode.final_video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                  >
                    <Play className="w-4 h-4 mr-2" />
                    Смотреть эпизод
                  </a>
                )}
              </div>

              <div className="grid grid-cols-5 gap-4 mb-4">
                <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                  <p className="text-2xl font-bold text-[var(--text-primary)]">{totalScenes}</p>
                  <p className="text-xs text-[var(--text-muted)]">Сцен</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                  <p className="text-2xl font-bold text-blue-500">{scenesWithImages}</p>
                  <p className="text-xs text-[var(--text-muted)]">Кадры</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                  <p className="text-2xl font-bold text-purple-500">{scenesWithVideos}</p>
                  <p className="text-xs text-[var(--text-muted)]">Видео</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                  <p className="text-2xl font-bold text-orange-500">{scenesWithVoice}</p>
                  <p className="text-xs text-[var(--text-muted)]">Озвучка</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                  <p className="text-2xl font-bold text-green-500">{scenesWithFinal}</p>
                  <p className="text-xs text-[var(--text-muted)]">Готово</p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleGenerateScript}
                  disabled={processing === 'script' || !selectedChatModel}
                  className="btn btn-secondary text-sm"
                >
                  {processing === 'script' ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Wand2 className="w-4 h-4 mr-1" />}
                  Сценарий
                </button>

                <button
                  onClick={handleMergeVideos}
                  disabled={processing === 'merge' || scenesWithFinal === 0}
                  className="btn btn-primary text-sm"
                >
                  {processing === 'merge' ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Film className="w-4 h-4 mr-1" />}
                  Склеить эпизод
                </button>
              </div>
            </div>

            {/* Scenes */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-[var(--text-primary)]">Сцены</h3>
                <button onClick={() => setShowSceneModal(true)} className="btn btn-secondary">
                  <Plus className="w-4 h-4 mr-2" />
                  Добавить сцену
                </button>
              </div>

              {episode.scenes?.length === 0 ? (
                <div className="card text-center py-12">
                  <Film className="w-12 h-12 text-[var(--text-muted)] mx-auto mb-4" />
                  <p className="text-[var(--text-muted)] mb-4">Сцены ещё не созданы</p>
                  <div className="flex gap-2 justify-center">
                    <button
                      onClick={handleGenerateScript}
                      disabled={processing === 'script' || !selectedChatModel}
                      className="btn btn-primary"
                    >
                      <Wand2 className="w-4 h-4 mr-2" />
                      Сгенерировать сценарий
                    </button>
                    <button onClick={() => setShowSceneModal(true)} className="btn btn-secondary">
                      <Plus className="w-4 h-4 mr-2" />
                      Создать вручную
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {episode.scenes?.map((scene) => (
                    <div 
                      key={scene.id} 
                      className={`card transition-all ${
                        dragOverScene?.id === scene.id ? 'border-[var(--accent)]' : ''
                      } ${draggedScene?.id === scene.id ? 'opacity-50' : ''}`}
                      draggable
                      onDragStart={(e) => handleDragStart(e, scene)}
                      onDragOver={(e) => handleDragOver(e, scene)}
                      onDragEnd={handleDragEnd}
                    >
                      {/* Scene Header */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="cursor-grab text-[var(--text-muted)]">
                            <GripVertical className="w-5 h-5" />
                          </div>
                          
                          <div className="w-20 h-12 rounded-lg overflow-hidden bg-[var(--bg-tertiary)] flex-shrink-0">
                            {scene.scene_image_url ? (
                              <img src={scene.scene_image_url} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[var(--text-muted)] font-bold">
                                {scene.scene_number}
                              </div>
                            )}
                          </div>
                          
                          <div 
                            className="min-w-0 cursor-pointer"
                            onClick={() => setExpandedScene(expandedScene === scene.id ? null : scene.id)}
                          >
                            <h4 className="font-medium text-[var(--text-primary)]">
                              Сцена {scene.scene_number}: {scene.title || scene.location || 'Без названия'}
                            </h4>
                            <p className="text-sm text-[var(--text-muted)] truncate max-w-md">
                              {scene.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Status Icons */}
                          <div className="flex items-center gap-1">
                            <span className={`w-6 h-6 rounded flex items-center justify-center text-xs ${
                              scene.scene_image_url ? 'bg-blue-500/20 text-blue-400' : 'bg-gray-500/20 text-gray-500'
                            }`} title="Изображение">🖼️</span>
                            <span className={`w-6 h-6 rounded flex items-center justify-center text-xs ${
                              scene.scene_video_url ? 'bg-purple-500/20 text-purple-400' : 'bg-gray-500/20 text-gray-500'
                            }`} title="Видео">🎬</span>
                            <span className={`w-6 h-6 rounded flex items-center justify-center text-xs ${
                              scene.voice_audio_url ? 'bg-orange-500/20 text-orange-400' : 'bg-gray-500/20 text-gray-500'
                            }`} title="Озвучка">🎤</span>
                            <span className={`w-6 h-6 rounded flex items-center justify-center text-xs ${
                              scene.music_audio_url ? 'bg-pink-500/20 text-pink-400' : 'bg-gray-500/20 text-gray-500'
                            }`} title="Музыка">🎵</span>
                            <span className={`w-6 h-6 rounded flex items-center justify-center text-xs ${
                              scene.final_scene_url ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-500'
                            }`} title="Финал">✅</span>
                          </div>
                          
                          <span className="text-sm text-[var(--text-muted)]">{scene.duration_seconds}s</span>

                          <button
                            onClick={() => startEditingScene(scene)}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--accent)]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          
                          <button
                            onClick={() => setExpandedScene(expandedScene === scene.id ? null : scene.id)}
                            className="p-1 text-[var(--text-muted)]"
                          >
                            {expandedScene === scene.id ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                          </button>
                        </div>
                      </div>

                      {/* Expanded Content */}
                      {expandedScene === scene.id && (
                        <div className="mt-4 pt-4 border-t border-[var(--border-color)]">
                          {/* Tabs */}
                          <div className="flex gap-2 mb-4">
                            <button
                              onClick={() => setActiveSceneTab('visual')}
                              className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                                activeSceneTab === 'visual' 
                                  ? 'bg-[var(--accent)] text-white' 
                                  : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
                              }`}
                            >
                              <ImageIcon className="w-4 h-4 inline mr-1" />
                              Визуал
                            </button>
                            <button
                              onClick={() => setActiveSceneTab('audio')}
                              className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                                activeSceneTab === 'audio' 
                                  ? 'bg-[var(--accent)] text-white' 
                                  : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
                              }`}
                            >
                              <Volume2 className="w-4 h-4 inline mr-1" />
                              Аудио
                            </button>
                          </div>

                          {activeSceneTab === 'visual' ? (
                          /* VISUAL TAB */
                          <div className="grid grid-cols-2 gap-6">
                            {/* Left: Details */}
                            <div className="space-y-4">
                              {editingScene === scene.id ? (
                                <>
                                  <div>
                                    <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Описание</label>
                                    <textarea
                                      value={editForm.description}
                                      onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                                      className="input resize-none mt-1"
                                      rows={3}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Действие</label>
                                    <textarea
                                      value={editForm.action}
                                      onChange={(e) => setEditForm({ ...editForm, action: e.target.value })}
                                      className="input resize-none mt-1"
                                      rows={2}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Диалоги</label>
                                    <textarea
                                      value={editForm.dialogue}
                                      onChange={(e) => setEditForm({ ...editForm, dialogue: e.target.value })}
                                      className="input resize-none mt-1"
                                      rows={3}
                                      placeholder="Персонаж: Реплика"
                                    />
                                  </div>
                                  {/* Duration */}
                                  <div>
                                    <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Длительность видео</label>
                                    <div className="flex gap-2 mt-1">
                                      {[5, 10].map(d => (
                                        <button
                                          key={d}
                                          type="button"
                                          onClick={() => setEditForm({ ...editForm, duration_seconds: d })}
                                          className={`flex-1 py-2 rounded-lg transition-colors ${
                                            editForm.duration_seconds === d
                                              ? 'bg-[var(--accent)] text-white'
                                              : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
                                          }`}
                                        >
                                          {d} сек
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => saveSceneEdit(scene.id)}
                                      disabled={processing === `save-${scene.id}`}
                                      className="btn btn-primary flex-1 flex items-center justify-center"
                                    >
                                      {processing === `save-${scene.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Save className="w-4 h-4 mr-1" /> Сохранить</>}
                                    </button>
                                    <button onClick={() => setEditingScene(null)} className="btn btn-secondary">Отмена</button>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div>
                                    <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Описание</label>
                                    <p className="text-sm text-[var(--text-primary)] mt-1">{scene.description}</p>
                                  </div>
                                  {scene.action && (
                                    <div>
                                      <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Действие</label>
                                      <p className="text-sm text-[var(--text-primary)] mt-1">{scene.action}</p>
                                    </div>
                                  )}
                                  {scene.dialogue && (
                                    <div>
                                      <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Диалоги</label>
                                      <p className="text-sm text-[var(--text-primary)] mt-1 whitespace-pre-line">{scene.dialogue}</p>
                                    </div>
                                  )}
                                  {/* Duration Display */}
                                  <div>
                                    <label className="text-xs font-medium text-[var(--text-muted)] uppercase">Длительность</label>
                                    <p className="text-sm text-[var(--text-primary)] mt-1">{scene.duration_seconds || 5} секунд</p>
                                  </div>
                                  <div className="flex flex-wrap gap-2 text-xs">
                                    {scene.location && <span className="px-2 py-1 rounded bg-[var(--bg-tertiary)]">📍 {scene.location}</span>}
                                    {scene.time_of_day && <span className="px-2 py-1 rounded bg-[var(--bg-tertiary)]">🕐 {scene.time_of_day}</span>}
                                    {scene.mood && <span className="px-2 py-1 rounded bg-[var(--bg-tertiary)]">🎭 {scene.mood}</span>}
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Right: Media */}
                            <div className="space-y-4">
                              {/* Image */}
                              <div>
                                <label className="text-xs font-medium text-[var(--text-muted)] uppercase mb-2 block">Изображение</label>
                                
                                {/* Reference Selection */}
                                <div className="mb-3 p-3 rounded-lg bg-[var(--bg-tertiary)]">
                                  <label className="text-xs font-medium text-[var(--text-muted)] uppercase mb-2 block">
                                    🖼️ Референс для генерации
                                  </label>
                                  
                                  <div className="space-y-2">
                                    {/* Select from previous scenes */}
                                    <select
                                      value={selectedReference[scene.id]?.type === 'scene' ? selectedReference[scene.id]?.value : ''}
                                      onChange={(e) => {
                                        if (e.target.value) {
                                          setSelectedReference(prev => ({
                                            ...prev,
                                            [scene.id]: { type: 'scene', value: parseInt(e.target.value) }
                                          }));
                                        } else {
                                          setSelectedReference(prev => {
                                            const copy = { ...prev };
                                            delete copy[scene.id];
                                            return copy;
                                          });
                                        }
                                      }}
                                      className="input text-sm w-full"
                                    >
                                      <option value="">Без референса</option>
                                      <optgroup label="Предыдущие сцены">
                                        {episode.scenes
                                          ?.filter(s => s.id !== scene.id && s.scene_image_url)
                                          .map(s => (
                                            <option key={s.id} value={s.id}>
                                              Сцена {s.scene_number}: {s.title || s.location || 'Без названия'}
                                            </option>
                                          ))
                                        }
                                      </optgroup>
                                    </select>

                                    {/* Or upload custom reference */}
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs text-[var(--text-muted)]">или</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        ref={el => referenceInputRefs.current[scene.id] = el}
                                        onChange={(e) => handleUploadReference(scene, e.target.files?.[0])}
                                        className="hidden"
                                      />
                                      <button
                                        onClick={() => referenceInputRefs.current[scene.id]?.click()}
                                        className="btn btn-secondary text-xs flex items-center"
                                      >
                                        <Upload className="w-3 h-3 mr-1" />
                                        Загрузить референс
                                      </button>
                                    </div>

                                    {/* Show selected reference */}
                                    {(selectedReference[scene.id] || scene.reference_image_url || scene.reference_scene_id) && (
                                      <div className="flex items-center gap-2 mt-2">
                                        {selectedReference[scene.id]?.type === 'scene' && (
                                          <>
                                            <img 
                                              src={episode.scenes?.find(s => s.id === selectedReference[scene.id].value)?.scene_image_url} 
                                              alt="Референс" 
                                              className="w-12 h-12 rounded object-cover"
                                            />
                                            <span className="text-xs text-[var(--text-muted)]">
                                              Референс: Сцена {episode.scenes?.find(s => s.id === selectedReference[scene.id].value)?.scene_number}
                                            </span>
                                          </>
                                        )}
                                        {selectedReference[scene.id]?.type === 'upload' && (
                                          <>
                                            <img 
                                              src={selectedReference[scene.id].preview} 
                                              alt="Референс" 
                                              className="w-12 h-12 rounded object-cover"
                                            />
                                            <span className="text-xs text-[var(--text-muted)]">Загруженный референс</span>
                                          </>
                                        )}
                                        {!selectedReference[scene.id] && scene.reference_scene_id && (
                                          <>
                                            <img 
                                              src={episode.scenes?.find(s => s.id === scene.reference_scene_id)?.scene_image_url} 
                                              alt="Референс" 
                                              className="w-12 h-12 rounded object-cover"
                                            />
                                            <span className="text-xs text-green-500">✓ Сохранённый референс</span>
                                          </>
                                        )}
                                        {!selectedReference[scene.id] && scene.reference_image_url && !scene.reference_scene_id && (
                                          <>
                                            <img 
                                              src={scene.reference_image_url} 
                                              alt="Референс" 
                                              className="w-12 h-12 rounded object-cover"
                                            />
                                            <span className="text-xs text-green-500">✓ Загруженный референс</span>
                                          </>
                                        )}
                                        <button
                                          onClick={() => {
                                            setSelectedReference(prev => {
                                              const copy = { ...prev };
                                              delete copy[scene.id];
                                              return copy;
                                            });
                                            // Также очищаем сохранённый референс
                                            api.put(`/series/scenes/${scene.id}`, {
                                              reference_scene_id: null,
                                              reference_image_url: null,
                                            });
                                          }}
                                          className="text-red-500 text-xs hover:underline"
                                        >
                                          Убрать
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {scene.scene_image_url ? (
                                  <div className="space-y-2">
                                    <div 
                                      className="relative group cursor-pointer"
                                      onClick={() => setFullscreenImage(scene.scene_image_url)}
                                    >
                                      <img 
                                        src={scene.scene_image_url} 
                                        alt="" 
                                        className="w-full aspect-video object-cover rounded-lg hover:opacity-90 transition-opacity" 
                                      />
                                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex items-center justify-center">
                                        <span className="text-white text-sm">🔍 Открыть</span>
                                      </div>
                                    </div>
                                    <div className="flex gap-2">
                                      <button
                                        onClick={() => handleGenerateSceneImage(scene)}
                                        disabled={processing === `scene-img-${scene.id}`}
                                        className="btn btn-secondary text-sm flex-1 flex items-center justify-center"
                                      >
                                        {processing === `scene-img-${scene.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1" />}
                                        Перегенерировать
                                      </button>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        ref={el => fileInputRefs.current[scene.id] = el}
                                        onChange={(e) => handleUploadSceneImage(scene, e.target.files?.[0])}
                                        className="hidden"
                                      />
                                      <button
                                        onClick={() => fileInputRefs.current[scene.id]?.click()}
                                        className="btn btn-secondary text-sm flex items-center justify-center"
                                      >
                                        <Upload className="w-4 h-4" />
                                      </button>
                                      <button
                                        onClick={() => handleDeleteSceneImage(scene)}
                                        className="btn btn-secondary text-sm text-red-500 flex items-center justify-center"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="w-full aspect-video bg-[var(--bg-secondary)] rounded-lg flex flex-col items-center justify-center gap-2 p-4">
                                    <div className="flex gap-2">
                                      <button
                                        onClick={() => handleGenerateSceneImage(scene)}
                                        disabled={processing === `scene-img-${scene.id}` || !selectedImageModel}
                                        className="btn btn-primary text-sm flex items-center justify-center"
                                      >
                                        {processing === `scene-img-${scene.id}` ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1" />}
                                        Сгенерировать
                                      </button>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        ref={el => fileInputRefs.current[scene.id] = el}
                                        onChange={(e) => handleUploadSceneImage(scene, e.target.files?.[0])}
                                        className="hidden"
                                      />
                                      <button
                                        onClick={() => fileInputRefs.current[scene.id]?.click()}
                                        className="btn btn-secondary text-sm flex items-center justify-center"
                                      >
                                        <Upload className="w-4 h-4 mr-1" />
                                        Загрузить
                                      </button>
                                    </div>
                                    {(selectedReference[scene.id] || scene.reference_scene_id || scene.reference_image_url) && (
                                      <p className="text-xs text-green-500 mt-2">
                                        ✓ Будет использован референс при генерации
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Video */}
                              <div>
                                <label className="text-xs font-medium text-[var(--text-muted)] uppercase mb-2 block">Видео</label>
                                {scene.scene_video_url ? (
                                  <div className="space-y-2">
                                    <video src={scene.scene_video_url} controls className="w-full aspect-video rounded-lg bg-black" />
                                    <div className="flex gap-2">
                                      <button
                                        onClick={() => handleGenerateSceneVideo(scene)}
                                        disabled={processing === `scene-vid-${scene.id}` || !selectedVideoModel}
                                        className="btn btn-secondary text-sm flex-1 flex items-center justify-center"
                                      >
                                        {processing === `scene-vid-${scene.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4 mr-1" />}
                                        Перегенерировать
                                      </button>
                                      <button
                                        onClick={() => handleDeleteSceneVideo(scene)}
                                        className="btn btn-secondary text-sm text-red-500 flex items-center justify-center"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="w-full aspect-video bg-[var(--bg-tertiary)] rounded-lg flex items-center justify-center">
                                    {scene.scene_image_url ? (
                                      <button
                                        onClick={() => handleGenerateSceneVideo(scene)}
                                        disabled={processing === `scene-vid-${scene.id}` || !selectedVideoModel}
                                        className="btn btn-primary text-sm flex items-center justify-center"
                                      >
                                        {processing === `scene-vid-${scene.id}` ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Video className="w-4 h-4 mr-1" />}
                                        Сгенерировать видео
                                      </button>
                                    ) : (
                                      <p className="text-sm text-[var(--text-muted)]">Сначала добавьте изображение</p>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="flex justify-end">
                                <button onClick={() => handleDeleteScene(scene.id)} className="btn btn-secondary text-red-500 text-sm flex items-center justify-center">
                                  <Trash2 className="w-4 h-4 mr-1" /> Удалить сцену
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                            /* AUDIO TAB */
                            <div className="space-y-6">
                              {/* Voice Section */}
                              <div className="p-4 rounded-xl bg-[var(--bg-tertiary)]">
                                <div className="flex items-center gap-2 mb-3">
                                  <Mic className="w-5 h-5 text-orange-500" />
                                  <h4 className="font-medium text-[var(--text-primary)]">Озвучка диалогов</h4>
                                </div>
                                
                                {scene.dialogue ? (
                                  <div className="space-y-3">
                                    {/* Parsed Dialogues Preview */}
                                    <div className="space-y-2">
                                      {scene.dialogue.split('\n').filter(line => line.trim()).map((line, idx) => {
                                        const match = line.match(/^([^:]+):\s*(.+)$/);
                                        const charName = match ? match[1].trim() : 'Рассказчик';
                                        const text = match ? match[2].trim() : line.trim();
                                        const character = series?.characters?.find(c => {
                                          const name = c.name.toLowerCase();
                                          const search = charName.toLowerCase();
                                          // Точное совпадение ИЛИ имя начинается с поиска ИЛИ поиск содержится в имени
                                          return name === search || 
                                                 name.startsWith(search + ' ') || 
                                                 name.split(' ')[0] === search;
                                        });
                                        
                                        return (
                                          <div key={idx} className="flex items-start gap-2 p-2 rounded-lg bg-[var(--bg-secondary)]">
                                            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-[var(--accent)]/20 flex items-center justify-center text-xs">
                                              {character?.reference_images?.[0] ? (
                                                <img src={character.reference_images[0]} alt="" className="w-8 h-8 rounded-full object-cover" />
                                              ) : (
                                                charName.charAt(0)
                                              )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                              <div className="flex items-center gap-2">
                                                <span className="text-sm font-medium text-[var(--accent)]">{charName}</span>
                                                {character?.elevenlabs_voice_id ? (
                                                  <span className="text-xs px-1.5 py-0.5 rounded bg-green-500/20 text-green-400">голос ✓</span>
                                                ) : (
                                                  <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400">нет голоса</span>
                                                )}
                                              </div>
                                              <p className="text-sm text-[var(--text-secondary)]">{text}</p>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>

                                    {/* Voice Audio Player */}
                                    {scene.voice_audio_url && (
                                      <div className="p-3 rounded-lg bg-[var(--bg-secondary)]">
                                        <p className="text-xs text-[var(--text-muted)] mb-2">Сгенерированная озвучка:</p>
                                        <audio src={scene.voice_audio_url} controls className="w-full h-10" />
                                      </div>
                                    )}

                                    {/* Generate Button */}
                                    <button
                                      onClick={() => handleGenerateVoice(scene)}
                                      disabled={processing === `scene-voice-${scene.id}`}
                                      className="btn btn-primary w-full flex items-center justify-center"
                                    >
                                      {processing === `scene-voice-${scene.id}` ? (
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                      ) : (
                                        <Mic className="w-4 h-4 mr-2" />
                                      )}
                                      {scene.voice_audio_url ? 'Перегенерировать озвучку' : 'Сгенерировать озвучку'}
                                    </button>

                                    <p className="text-xs text-[var(--text-muted)]">
                                      💡 Формат диалогов: <code className="px-1 py-0.5 rounded bg-[var(--bg-secondary)]">Персонаж: Реплика</code>
                                      <br />Каждая строка — отдельная реплика. Персонажи определяются по имени.
                                    </p>
                                  </div>
                                ) : (
                                  <div className="text-center py-4">
                                    <p className="text-sm text-[var(--text-muted)] mb-2">Нет диалогов для озвучки</p>
                                    <button
                                      onClick={() => startEditingScene(scene)}
                                      className="btn btn-secondary text-sm"
                                    >
                                      <Edit3 className="w-4 h-4 mr-1" />
                                      Добавить диалоги
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Music Section */}
                              <div className="p-4 rounded-xl bg-[var(--bg-tertiary)]">
                                <div className="flex items-center gap-2 mb-3">
                                  <Music className="w-5 h-5 text-pink-500" />
                                  <h4 className="font-medium text-[var(--text-primary)]">Фоновая музыка</h4>
                                </div>

                                {scene.music_audio_url ? (
                                  <div className="space-y-3">
                                    <audio src={scene.music_audio_url} controls className="w-full h-10" />
                                    <div className="flex gap-2">
                                      <select
                                        onChange={(e) => e.target.value && handleAddMusic(scene, e.target.value)}
                                        className="input flex-1 text-sm"
                                        disabled={processing === `scene-music-${scene.id}`}
                                      >
                                        <option value="">Сменить стиль...</option>
                                        {musicStyles.map(style => (
                                          <option key={style} value={style}>{style}</option>
                                        ))}
                                      </select>
                                      <input
                                        type="file"
                                        accept="audio/*"
                                        ref={el => musicInputRefs.current[scene.id] = el}
                                        onChange={(e) => handleUploadMusic(scene, e.target.files?.[0])}
                                        className="hidden"
                                      />
                                      <button
                                        onClick={() => musicInputRefs.current[scene.id]?.click()}
                                        disabled={processing === `scene-music-upload-${scene.id}`}
                                        className="btn btn-secondary text-sm flex items-center justify-center"
                                      >
                                        <Upload className="w-4 h-4" />
                                      </button>
                                      <button
                                        onClick={() => {
                                          // Удалить музыку
                                          api.post(`/series/scenes/${scene.id}/add-music`, { style: null }).then(() => {
                                            setEpisode(prev => ({
                                              ...prev,
                                              scenes: prev.scenes.map(s => s.id === scene.id ? { ...s, music_audio_url: null } : s)
                                            }));
                                          });
                                        }}
                                        className="btn btn-secondary text-sm text-red-500 flex items-center justify-center"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-3">
                                    <p className="text-sm text-[var(--text-muted)]">Выберите стиль музыки:</p>
                                    <div className="flex flex-wrap gap-2">
                                      {musicStyles.length > 0 ? musicStyles.map(style => (
                                        <button
                                          key={style}
                                          onClick={() => handleAddMusic(scene, style)}
                                          disabled={processing === `scene-music-${scene.id}`}
                                          className="px-3 py-1.5 rounded-lg text-sm bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--accent)] hover:text-white transition-colors"
                                        >
                                          {style}
                                        </button>
                                      )) : (
                                        <p className="text-sm text-[var(--text-muted)]">Стили музыки не загружены</p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-color)]">
                                      <span className="text-sm text-[var(--text-muted)]">Или загрузите свой трек:</span>
                                      <input
                                        type="file"
                                        accept="audio/*"
                                        ref={el => musicInputRefs.current[`upload-${scene.id}`] = el}
                                        onChange={(e) => handleUploadMusic(scene, e.target.files?.[0])}
                                        className="hidden"
                                      />
                                      <button
                                        onClick={() => musicInputRefs.current[`upload-${scene.id}`]?.click()}
                                        disabled={processing === `scene-music-upload-${scene.id}`}
                                        className="btn btn-secondary text-sm flex items-center justify-center"
                                      >
                                        {processing === `scene-music-upload-${scene.id}` ? (
                                          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                                        ) : (
                                          <Upload className="w-4 h-4 mr-1" />
                                        )}
                                        Загрузить
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* LipSync Section */}
                              <div className="p-4 rounded-xl bg-[var(--bg-tertiary)]">
                                <div className="flex items-center gap-2 mb-3">
                                  <span className="text-xl">👄</span>
                                  <h4 className="font-medium text-[var(--text-primary)]">LipSync (синхронизация губ)</h4>
                                </div>

                                {scene.lipsync_video_url ? (
                                  <div className="space-y-3">
                                    <video src={scene.lipsync_video_url} controls className="w-full aspect-video rounded-lg bg-black" />
                                    <button
                                      onClick={() => handleGenerateLipSync(scene)}
                                      disabled={processing === `scene-lipsync-${scene.id}`}
                                      className="btn btn-secondary w-full flex items-center justify-center"
                                    >
                                      {processing === `scene-lipsync-${scene.id}` ? (
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                      ) : (
                                        <Sparkles className="w-4 h-4 mr-2" />
                                      )}
                                      Перегенерировать LipSync
                                    </button>
                                  </div>
                                ) : (
                                  <div>
                                    {scene.scene_video_url && scene.voice_audio_url ? (
                                      <div className="space-y-3">
                                        <p className="text-sm text-[var(--text-muted)]">
                                          LipSync синхронизирует движение губ персонажа с озвучкой.
                                        </p>
                                        <button
                                          onClick={() => handleGenerateLipSync(scene)}
                                          disabled={processing === `scene-lipsync-${scene.id}`}
                                          className="btn btn-primary w-full flex items-center justify-center"
                                        >
                                          {processing === `scene-lipsync-${scene.id}` ? (
                                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                          ) : (
                                            <Sparkles className="w-4 h-4 mr-2" />
                                          )}
                                          Сгенерировать LipSync
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="text-center py-4">
                                        <p className="text-sm text-[var(--text-muted)]">
                                          Для LipSync нужны:
                                        </p>
                                        <div className="flex justify-center gap-4 mt-2">
                                          <span className={scene.scene_video_url ? 'text-green-500' : 'text-red-500'}>
                                            {scene.scene_video_url ? '✓' : '✗'} Видео
                                          </span>
                                          <span className={scene.voice_audio_url ? 'text-green-500' : 'text-red-500'}>
                                            {scene.voice_audio_url ? '✓' : '✗'} Озвучка
                                          </span>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Final Scene Build */}
                              <div className="p-4 rounded-xl bg-gradient-to-r from-[var(--accent)]/10 to-purple-500/10 border border-[var(--accent)]/30">
                                <div className="flex items-center gap-2 mb-3">
                                  <Layers className="w-5 h-5 text-[var(--accent)]" />
                                  <h4 className="font-medium text-[var(--text-primary)]">Финальная сборка сцены</h4>
                                </div>

                                <p className="text-sm text-[var(--text-muted)] mb-3">
                                  Объединяет все элементы в одно видео:
                                </p>

                                <div className="grid grid-cols-3 gap-2 mb-4">
                                  <div className={`p-2 rounded-lg text-center text-sm ${
                                    (scene.lipsync_video_url || scene.scene_video_url) ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'
                                  }`}>
                                    🎬 Видео {scene.lipsync_video_url ? '(LipSync)' : ''}
                                  </div>
                                  <div className={`p-2 rounded-lg text-center text-sm ${
                                    scene.voice_audio_url ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'
                                  }`}>
                                    🎤 Озвучка
                                  </div>
                                  <div className={`p-2 rounded-lg text-center text-sm ${
                                    scene.music_audio_url ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'
                                  }`}>
                                    🎵 Музыка
                                  </div>
                                </div>

                                {scene.final_scene_url && (
                                  <div className="mb-4">
                                    <video src={scene.final_scene_url} controls className="w-full aspect-video rounded-lg bg-black" />
                                  </div>
                                )}

                                <button
                                  onClick={() => handleBuildFinalScene(scene)}
                                  disabled={processing === `scene-final-${scene.id}` || (!scene.scene_video_url && !scene.lipsync_video_url)}
                                  className="btn btn-primary w-full flex items-center justify-center"
                                >
                                  {processing === `scene-final-${scene.id}` ? (
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  ) : (
                                    <Layers className="w-4 h-4 mr-2" />
                                  )}
                                  {scene.final_scene_url ? 'Пересобрать финальную сцену' : 'Собрать финальную сцену'}
                                </button>

                                {!scene.scene_video_url && !scene.lipsync_video_url && (
                                  <p className="text-xs text-[var(--text-muted)] mt-2 text-center">
                                    Сначала сгенерируйте видео во вкладке "Визуал"
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scene Modal */}
        {showSceneModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 overflow-y-auto">
            <div className="bg-[var(--bg-secondary)] rounded-2xl w-full max-w-2xl border border-[var(--border-color)] my-8">
              <div className="p-6 border-b border-[var(--border-color)] flex items-center justify-between">
                <h2 className="text-xl font-semibold text-[var(--text-primary)]">Новая сцена</h2>
                <button onClick={() => setShowSceneModal(false)} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateScene} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">Описание сцены *</label>
                  <textarea
                    value={newScene.description}
                    onChange={(e) => setNewScene({ ...newScene, description: e.target.value })}
                    className="input resize-none"
                    rows={3}
                    placeholder="Что видно в кадре..."
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">Действие (для видео)</label>
                  <textarea
                    value={newScene.action}
                    onChange={(e) => setNewScene({ ...newScene, action: e.target.value })}
                    className="input resize-none"
                    rows={2}
                    placeholder="Как двигаются персонажи и камера..."
                  />
                </div>

                <div>
                  <label className="block text-sm text-[var(--text-secondary)] mb-2">Диалоги (для озвучки)</label>
                  <textarea
                    value={newScene.dialogue}
                    onChange={(e) => setNewScene({ ...newScene, dialogue: e.target.value })}
                    className="input resize-none"
                    rows={3}
                    placeholder="Персонаж: Реплика&#10;Другой персонаж: Ответ"
                  />
                </div>

                {series?.characters?.length > 0 && (
                  <div>
                    <label className="block text-sm text-[var(--text-secondary)] mb-2">Персонажи в сцене</label>
                    <div className="flex flex-wrap gap-2">
                      {series.characters.map(char => (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => toggleCharacterInScene(char.id)}
                          className={`px-3 py-1.5 rounded-lg text-sm transition-colors flex items-center gap-2 ${
                            newScene.character_ids?.includes(char.id)
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {char.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-[var(--text-secondary)] mb-2">Локация</label>
                    <input
                      type="text"
                      value={newScene.location}
                      onChange={(e) => setNewScene({ ...newScene, location: e.target.value })}
                      className="input"
                      placeholder="Место действия"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[var(--text-secondary)] mb-2">Время суток</label>
                    <select
                      value={newScene.time_of_day}
                      onChange={(e) => setNewScene({ ...newScene, time_of_day: e.target.value })}
                      className="input"
                    >
                      <option value="day">День</option>
                      <option value="night">Ночь</option>
                      <option value="sunset">Закат</option>
                      <option value="dawn">Рассвет</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-[var(--text-secondary)] mb-2">Настроение</label>
                    <input
                      type="text"
                      value={newScene.mood}
                      onChange={(e) => setNewScene({ ...newScene, mood: e.target.value })}
                      className="input"
                      placeholder="Напряжённое, радостное..."
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[var(--text-secondary)] mb-2">Длительность</label>
                    <div className="flex gap-2">
                      {[5, 10].map(d => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setNewScene({ ...newScene, duration_seconds: d })}
                          className={`flex-1 py-2 rounded-lg transition-colors ${
                            newScene.duration_seconds === d
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {d} сек
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 pt-4">
                  <button type="button" onClick={() => setShowSceneModal(false)} className="btn btn-secondary flex-1">
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={processing === 'scene' || !newScene.description.trim()}
                    className="btn btn-primary flex-1"
                  >
                    {processing === 'scene' ? 'Создание...' : 'Создать сцену'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
      {/* Fullscreen Image Modal */}
      {fullscreenImage && (
        <div 
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4 cursor-pointer"
          onClick={() => setFullscreenImage(null)}
        >
          <button 
            className="absolute top-4 right-4 text-white hover:text-gray-300 z-10"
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
          
          <a  href={fullscreenImage}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-4 right-4 btn btn-secondary"
            onClick={(e) => e.stopPropagation()}
          >
            Открыть в новой вкладке
          </a>
        </div>
      )}
    </Layout>
  );
}