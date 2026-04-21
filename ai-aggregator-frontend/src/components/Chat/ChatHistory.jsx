import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, MoreVertical, Pin, Pencil, Trash2, X } from 'lucide-react';
import api from '../../lib/api';

export default function ChatHistory({ isOpen, onClose, currentChatId, onSelectChat }) {
  const [chats, setChats] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [renaming, setRenaming] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (isOpen) {
      fetchChats();
    } else {
      setMenuOpen(null);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      const contextMenu = document.getElementById('chat-context-menu');
      
      if (contextMenu && contextMenu.contains(event.target)) {
        return;
      }
      
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        onClose();
        setMenuOpen(null);
      }
    };

    const handleScroll = () => {
      setMenuOpen(null);
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('scroll', handleScroll, true);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen, onClose]);

  const fetchChats = async () => {
    try {
      const response = await api.get('/chats?per_page=50');
      setChats(response.data.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const groupChatsByDate = (chats) => {
    const groups = {};
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const pinned = chats.filter(chat => chat.is_favorite);
    const unpinned = chats.filter(chat => !chat.is_favorite);

    if (pinned.length > 0) {
      groups['Закреплённые'] = pinned;
    }

    unpinned.forEach((chat) => {
      const chatDate = new Date(chat.updated_at);
      let groupKey;

      if (chatDate.toDateString() === today.toDateString()) {
        groupKey = 'Сегодня';
      } else if (chatDate.toDateString() === yesterday.toDateString()) {
        groupKey = 'Вчера';
      } else if (chatDate > new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000)) {
        groupKey = 'На этой неделе';
      } else {
        groupKey = 'Ранее';
      }

      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(chat);
    });

    return groups;
  };

  const filteredChats = chats.filter((chat) =>
    (chat.title || 'Новый чат').toLowerCase().includes(search.toLowerCase())
  );

  const groupedChats = groupChatsByDate(filteredChats);

  const handleMenuClick = (e, chatId) => {
    e.preventDefault();
    e.stopPropagation();
    
    const rect = e.currentTarget.getBoundingClientRect();
    
    setMenuPosition({
      top: rect.top,
      left: rect.right + 8,
    });
    setMenuOpen(menuOpen === chatId ? null : chatId);
  };

  const handleRename = async (chatId) => {
    if (!newTitle.trim()) return;
    try {
      await api.put(`/chats/${chatId}`, { title: newTitle });
      setChats(chats.map((c) => (c.id === chatId ? { ...c, title: newTitle } : c)));
      setRenaming(null);
      setNewTitle('');
    } catch (err) {
      console.error(err);
    }
  };

  const handlePin = async (chatId) => {
    try {
      const chat = chats.find((c) => c.id === chatId);
      await api.put(`/chats/${chatId}`, { is_favorite: !chat.is_favorite });
      setChats(chats.map((c) => (c.id === chatId ? { ...c, is_favorite: !c.is_favorite } : c)));
      setMenuOpen(null);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (chatId) => {
    setMenuOpen(null);
    if (!confirm('Удалить этот чат?')) return;
    try {
      await api.delete(`/chats/${chatId}`);
      setChats(chats.filter((c) => c.id !== chatId));
      if (currentChatId === chatId) {
        navigate('/chat');
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (!isOpen) return null;

  const menuChat = chats.find(c => c.id === menuOpen);

  return (
    <>
      <div
        ref={dropdownRef}
        className="absolute top-full left-0 mt-2 w-80 rounded-xl py-2 z-50 max-h-[70vh] flex flex-col"
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          boxShadow: '0 10px 40px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Header */}
        <div className="p-3 border-b border-[var(--border-color)]">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-2">
            История чатов
          </h3>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Поиск по чатам"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input pl-9 py-2 text-sm"
            />
          </div>
        </div>

        {/* Chat List */}
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {loading ? (
            <div className="p-4 text-center text-[var(--text-muted)]">
              Загрузка...
            </div>
          ) : Object.keys(groupedChats).length === 0 ? (
            <div className="p-4 text-center text-[var(--text-muted)]">
              Чаты не найдены
            </div>
          ) : (
            Object.entries(groupedChats).map(([group, groupChats]) => (
              <div key={group}>
                <div className="px-3 py-2 text-xs font-medium text-[var(--text-muted)] uppercase">
                  {group}
                </div>
                {groupChats.map((chat) => (
                  <div
                    key={chat.id}
                    className={`relative group ${
                      currentChatId === chat.id ? 'bg-[var(--bg-hover)]' : ''
                    }`}
                  >
                    {renaming === chat.id ? (
                      <div className="px-3 py-2 flex items-center gap-2">
                        <input
                          type="text"
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRename(chat.id);
                            if (e.key === 'Escape') setRenaming(null);
                          }}
                          className="input py-1 text-sm flex-1"
                          autoFocus
                        />
                        <button
                          onClick={() => setRenaming(null)}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div
                        onClick={() => {
                          onSelectChat(chat.id);
                          onClose();
                        }}
                        className="px-4 py-2 flex items-center justify-between cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <div className="flex-1 min-w-0 flex items-center gap-2">
                          {chat.is_favorite && (
                            <Pin className="w-3 h-3 text-[var(--accent)] flex-shrink-0" />
                          )}
                          <p className="text-sm truncate text-[var(--text-secondary)]">
                            {chat.title || 'Новый чат'}
                          </p>
                        </div>
                        <button
                          onClick={(e) => handleMenuClick(e, chat.id)}
                          className="p-1.5 opacity-0 group-hover:opacity-100 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] rounded transition-all"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Context Menu - ВЫНЕСЕН ЗА ПРЕДЕЛЫ ОСНОВНОГО DROPDOWN */}
      {menuOpen && menuChat && (
        <div
          id="chat-context-menu"
          className="fixed rounded-xl py-2"
          style={{
            top: menuPosition.top,
            left: menuPosition.left,
            zIndex: 9999,
            backgroundColor: '#1a1a1a',
            border: '1px solid #2a2a2a',
            boxShadow: '0 10px 40px rgba(0, 0, 0, 0.7)',
            minWidth: '160px',
          }}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              setRenaming(menuOpen);
              setNewTitle(menuChat.title || '');
              setMenuOpen(null);
            }}
            className="w-full px-4 py-2 text-left text-sm text-[#a0a0a0] hover:bg-[#252525] hover:text-white flex items-center gap-2 transition-colors"
          >
            <Pencil className="w-4 h-4" />
            Переименовать
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handlePin(menuOpen);
            }}
            className="w-full px-4 py-2 text-left text-sm text-[#a0a0a0] hover:bg-[#252525] hover:text-white flex items-center gap-2 transition-colors"
          >
            <Pin className="w-4 h-4" />
            {menuChat.is_favorite ? 'Открепить' : 'Закрепить'}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(menuOpen);
            }}
            className="w-full px-4 py-2 text-left text-sm text-[#ef4444] hover:bg-[#252525] flex items-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Удалить
          </button>
        </div>
      )}
    </>
  );
}