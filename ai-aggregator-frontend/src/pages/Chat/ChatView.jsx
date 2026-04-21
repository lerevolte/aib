import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  Send, 
  Plus, 
  History, 
  Settings, 
  Loader2,
  Sparkles
} from 'lucide-react';
import api from '../../lib/api';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';
import ChatHistory from '../../components/Chat/ChatHistory';
import ChatSettings from '../../components/Chat/ChatSettings';

// Иконки провайдеров (можно заменить на реальные)
const providerIcons = {
  'openai': '🤖',
  'anthropic': '🎭',
  'google': '✨',
  'deepseek': '🔍',
  'grok': '⚡',
  'perplexity': '🎯',
};

export default function ChatView() {
  const { id } = useParams();
  const navigate = useNavigate();
  
  const [providers, setProviders] = useState([]);
  const [models, setModels] = useState([]);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [selectedModel, setSelectedModel] = useState(null);
  
  const [chat, setChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const { updateBalance } = useAuthStore();

  useEffect(() => {
    fetchModels();
  }, []);

  useEffect(() => {
    if (id) {
      fetchChat();
    } else {
      setChat(null);
      setMessages([]);
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const fetchModels = async () => {
    try {
      const response = await api.get('/models?category=chat');
      const allModels = response.data.models || [];
      setModels(allModels);

      // Группируем по провайдерам
      const uniqueProviders = [];
      const seen = new Set();
      
      allModels.forEach((model) => {
        if (!seen.has(model.provider?.slug)) {
          seen.add(model.provider?.slug);
          uniqueProviders.push(model.provider);
        }
      });
      
      setProviders(uniqueProviders);
      
      if (uniqueProviders.length > 0) {
        setSelectedProvider(uniqueProviders[0]);
        const providerModels = allModels.filter(
          (m) => m.provider?.slug === uniqueProviders[0].slug
        );
        if (providerModels.length > 0) {
          setSelectedModel(providerModels[0]);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchChat = async () => {
    try {
      const response = await api.get(`/chats/${id}`);
      setChat(response.data.chat);
      setMessages(response.data.chat.messages || []);
      
      // Устанавливаем выбранную модель из чата
      if (response.data.chat.ai_model) {
        const chatModel = models.find(
          (m) => m.id === response.data.chat.ai_model.id
        );
        if (chatModel) {
          setSelectedModel(chatModel);
          setSelectedProvider(chatModel.provider);
        }
      }
    } catch (err) {
      console.error(err);
      navigate('/chat');
    } finally {
      setLoading(false);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleProviderChange = (provider) => {
    setSelectedProvider(provider);
    const providerModels = models.filter(
      (m) => m.provider?.slug === provider.slug
    );
    if (providerModels.length > 0) {
      setSelectedModel(providerModels[0]);
    }
  };

  const createNewChat = async () => {
    if (!selectedModel) return;
    
    try {
      const response = await api.post('/chats', {
        model_slug: selectedModel.slug,
      });
      navigate(`/chat/${response.data.chat.id}`);
    } catch (err) {
      console.error(err);
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || sending) return;

    // Если нет активного чата, создаём новый
    let chatId = id;
    if (!chatId) {
      try {
        const response = await api.post('/chats', {
          model_slug: selectedModel.slug,
        });
        chatId = response.data.chat.id;
        setChat(response.data.chat);
        navigate(`/chat/${chatId}`, { replace: true });
      } catch (err) {
        console.error(err);
        return;
      }
    }

    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: input.trim(),
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setSending(true);

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    try {
      const response = await api.post(`/chats/${chatId}/messages`, {
        content: userMessage.content,
      });

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== userMessage.id),
        response.data.user_message,
        response.data.assistant_message,
      ]);

      updateBalance(response.data.balance);

      if (!chat?.title && response.data.user_message) {
        setChat((prev) => ({
          ...prev,
          title: response.data.user_message.content.substring(0, 50),
        }));
      }
    } catch (err) {
      console.error(err);
      setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
      alert(err.response?.data?.message || 'Ошибка отправки сообщения');
    } finally {
      setSending(false);
    }
  };

  const handleTextareaChange = (e) => {
    setInput(e.target.value);
    
    // Auto-resize textarea
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px';
  };

  const providerModels = models.filter(
    (m) => m.provider?.slug === selectedProvider?.slug
  );

  if (loading && id) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-screen">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--accent)]" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className={`flex flex-col h-screen ${settingsOpen ? 'mr-80' : ''} transition-all duration-300`}>
        {/* Header with Providers */}
        <header className="border-b border-[var(--border-color)] bg-[var(--bg-primary)]">
          {/* Provider Buttons */}
          <div className="px-6 py-3 flex items-center gap-2 overflow-x-auto">
            {providers.map((provider) => (
              <button
                key={provider.slug}
                onClick={() => handleProviderChange(provider)}
                className={`provider-btn ${
                  selectedProvider?.slug === provider.slug ? 'active' : ''
                }`}
              >
                <span>{providerIcons[provider.slug] || '🤖'}</span>
                <span>{provider.name}</span>
              </button>
            ))}
          </div>

          {/* Title and Actions */}
          <div className="px-6 py-3 flex items-center justify-between border-t border-[var(--border-color)]">
            <div className="flex items-center gap-4">
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                {selectedProvider?.name || 'Chat'}
              </h1>
              
              <button
                onClick={createNewChat}
                className="btn btn-secondary text-sm flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Новый чат
              </button>
              
              <div className="relative">
                <button
                  onClick={() => setHistoryOpen(!historyOpen)}
                  className="btn btn-secondary text-sm flex items-center gap-2"
                >
                  <History className="w-4 h-4" />
                  История чатов
                </button>
                
                <ChatHistory
                  isOpen={historyOpen}
                  onClose={() => setHistoryOpen(false)}
                  currentChatId={id ? parseInt(id) : null}
                  onSelectChat={(chatId) => navigate(`/chat/${chatId}`)}
                />
              </div>
            </div>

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
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-6 scrollbar-thin">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center mb-4">
                <Sparkles className="w-8 h-8 text-white" />
              </div>
              <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
                Начните диалог с {selectedModel?.name || 'AI'}
              </h2>
              <p className="text-[var(--text-muted)] max-w-md">
                Задайте вопрос или опишите задачу, и AI поможет вам найти решение
              </p>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-6">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                      message.role === 'user'
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{message.content}</p>
                    {message.credits_used > 0 && (
                      <p className={`text-xs mt-2 ${
                        message.role === 'user' ? 'text-indigo-200' : 'text-[var(--text-muted)]'
                      }`}>
                        {parseFloat(message.credits_used).toFixed(4)} кредитов
                      </p>
                    )}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex justify-start">
                  <div className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-2xl px-4 py-3">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t border-[var(--border-color)] bg-[var(--bg-primary)] px-6 py-4">
          <form onSubmit={sendMessage} className="max-w-4xl mx-auto">
            <div className="relative">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleTextareaChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(e);
                  }
                }}
                placeholder="Введите сообщение..."
                rows={1}
                className="input pr-12 resize-none min-h-[52px] max-h-[200px]"
              />
              <button
                type="submit"
                disabled={!input.trim() || sending}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-[var(--accent)] text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Settings Panel */}
      <ChatSettings
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        currentModel={selectedModel?.slug}
        onModelChange={setSelectedModel}
        models={providerModels}
      />
    </Layout>
  );
}