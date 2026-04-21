import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

const api = axios.create({
  baseURL: API_URL,
  timeout: 600000, // 10 минут - для длинных генераций (концепт, видео, lipsync)
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

// Добавляем токен к запросам
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Обрабатываем ошибки
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Авторизация
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      window.location.href = '/login';
      return Promise.reject(error);
    }

    // Явно помечаем таймаут, чтобы можно было его распознать в компонентах
    if (
      error.code === 'ECONNABORTED' ||
      error.message?.toLowerCase().includes('timeout') ||
      error.message?.toLowerCase().includes('network error')
    ) {
      error.isTimeout = true;
      error.userMessage =
        'Сервер ещё обрабатывает ваш запрос. Это может занять несколько минут. Пожалуйста, подождите и обновите страницу.';
    }

    return Promise.reject(error);
  }
);

export default api;