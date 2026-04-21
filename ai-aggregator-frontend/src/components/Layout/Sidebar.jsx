import { Link, useLocation } from 'react-router-dom';
import { 
  MessageSquare, 
  Palette, 
  Video, 
  Film,
  Music, 
  CreditCard, 
  Users,
  Settings,
  HelpCircle
} from 'lucide-react';
import useAuthStore from '../../store/authStore';

const menuItems = [
  { 
    id: 'text', 
    label: 'Текст', 
    icon: MessageSquare, 
    path: '/chat',
    color: '#22c55e'
  },
  { 
    id: 'design', 
    label: 'Дизайн', 
    icon: Palette, 
    path: '/images',
    color: '#a855f7'
  },
  { 
    id: 'video', 
    label: 'Видео', 
    icon: Video, 
    path: '/video',
    color: '#f97316'
  },
  { 
    id: 'series', 
    label: 'Сериалы', 
    icon: Film, 
    path: '/series',
    color: '#ec4899'
  },
  // { 
  //   id: 'audio', 
  //   label: 'Аудио', 
  //   icon: Music, 
  //   path: '/audio',
  //   color: '#06b6d4'
  // },
];

const bottomMenuItems = [
  { id: 'billing', label: 'Тарифы', icon: CreditCard, path: '/billing' },
  { id: 'referral', label: 'Партнёрка', icon: Users, path: '/referral' },
  { id: 'settings', label: 'Настройки', icon: Settings, path: '/settings' },
  // { id: 'help', label: 'Помощь', icon: HelpCircle, path: '/help' },
];

export default function Sidebar() {
  const location = useLocation();
  const { user } = useAuthStore();

  const isActive = (path) => location.pathname.startsWith(path);

  return (
    <div className="sidebar w-56 h-screen flex flex-col fixed left-0 top-0">
      {/* Logo */}
      <div className="p-4 border-b border-[var(--border-color)]">
        <Link to="/" className="flex items-center gap-2">
          <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">AI</span>
          </div>
          <span className="text-lg font-semibold text-[var(--text-primary)]">
            AI Aggregator
          </span>
        </Link>
      </div>

      {/* Main Menu */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto scrollbar-thin">
        {menuItems.map((item) => (
          <Link
            key={item.id}
            to={item.path}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 ${
              isActive(item.path)
                ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <item.icon 
              className="w-5 h-5" 
              style={{ color: isActive(item.path) ? item.color : undefined }}
            />
            <span>{item.label}</span>
          </Link>
        ))}

        <div className="h-px bg-[var(--border-color)] my-3" />

        {bottomMenuItems.map((item) => (
          <Link
            key={item.id}
            to={item.path}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 ${
              isActive(item.path)
                ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <item.icon className="w-5 h-5" />
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>

      {/* User Profile */}
      <Link
        to="/profile"
        className="p-3 border-t border-[var(--border-color)] flex items-center gap-3 hover:bg-[var(--bg-hover)] transition-colors"
      >
        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-medium">
          {user?.name?.charAt(0)?.toUpperCase() || 'U'}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
            {user?.name}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {parseFloat(user?.credit_balance || 0).toFixed(0)} кредитов
          </p>
        </div>
      </Link>
    </div>
  );
}