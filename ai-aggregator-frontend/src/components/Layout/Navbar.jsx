import { Link, useNavigate } from 'react-router-dom';
import { Menu, X, MessageSquare, Image, CreditCard, Users, LogOut, User } from 'lucide-react';
import { useState } from 'react';
import useAuthStore from '../../store/authStore';

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const { user, logout, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  if (!isAuthenticated) return null;

  return (
    <nav className="bg-white shadow-sm border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center">
            <Link to="/" className="text-xl font-bold text-indigo-600">
              AI Aggregator
            </Link>
            
            <div className="hidden md:flex ml-10 space-x-4">
              <Link to="/chat" className="flex items-center px-3 py-2 text-gray-600 hover:text-indigo-600">
                <MessageSquare className="w-5 h-5 mr-1" />
                Чат
              </Link>
              <Link to="/images" className="flex items-center px-3 py-2 text-gray-600 hover:text-indigo-600">
                <Image className="w-5 h-5 mr-1" />
                Изображения
              </Link>
              <Link to="/billing" className="flex items-center px-3 py-2 text-gray-600 hover:text-indigo-600">
                <CreditCard className="w-5 h-5 mr-1" />
                Биллинг
              </Link>
              <Link to="/referral" className="flex items-center px-3 py-2 text-gray-600 hover:text-indigo-600">
                <Users className="w-5 h-5 mr-1" />
                Партнёрка
              </Link>
            </div>
          </div>

          <div className="hidden md:flex items-center space-x-4">
            <div className="text-sm">
              <span className="text-gray-500">Баланс:</span>
              <span className="ml-1 font-semibold text-indigo-600">
                {parseFloat(user?.credit_balance || 0).toFixed(2)}
              </span>
            </div>
            
            <Link to="/profile" className="flex items-center text-gray-600 hover:text-indigo-600">
              <User className="w-5 h-5 mr-1" />
              {user?.name}
            </Link>
            
            <button onClick={handleLogout} className="text-gray-600 hover:text-red-600">
              <LogOut className="w-5 h-5" />
            </button>
          </div>

          <div className="md:hidden flex items-center">
            <button onClick={() => setIsOpen(!isOpen)} className="text-gray-600">
              {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {isOpen && (
        <div className="md:hidden border-t border-gray-200">
          <div className="px-2 pt-2 pb-3 space-y-1">
            <Link to="/chat" className="block px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
              Чат
            </Link>
            <Link to="/images" className="block px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
              Изображения
            </Link>
            <Link to="/billing" className="block px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
              Биллинг
            </Link>
            <Link to="/referral" className="block px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
              Партнёрка
            </Link>
            <Link to="/profile" className="block px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
              Профиль
            </Link>
            <button onClick={handleLogout} className="block w-full text-left px-3 py-2 text-red-600 hover:bg-gray-100 rounded-lg">
              Выйти
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}