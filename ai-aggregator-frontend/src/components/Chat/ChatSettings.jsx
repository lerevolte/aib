import { useState, useEffect } from 'react';
import { X, Info, Check, AlertCircle } from 'lucide-react';
import api from '../../lib/api';

export default function ChatSettings({ isOpen, onClose, currentModel, onModelChange, models }) {
  const [selectedModel, setSelectedModel] = useState(currentModel);

  useEffect(() => {
    setSelectedModel(currentModel);
  }, [currentModel]);

  const handleModelSelect = (model) => {
    setSelectedModel(model.slug);
    onModelChange(model);
  };

  const currentModelData = models.find((m) => m.slug === selectedModel);

  if (!isOpen) return null;

  return (
    <div className="fixed right-0 top-0 h-screen w-80 bg-[var(--bg-secondary)] border-l border-[var(--border-color)] z-40 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
        <h3 className="font-semibold text-[var(--text-primary)]">
          Настройки и стоимость
        </h3>
        <button
          onClick={onClose}
          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-6">
        {/* Model Selection */}
        <div>
          <label className="block text-sm font-medium text-[var(--text-secondary)] mb-2">
            Модель
          </label>
          <select
            value={selectedModel}
            onChange={(e) => {
              const model = models.find((m) => m.slug === e.target.value);
              if (model) handleModelSelect(model);
            }}
            className="input"
          >
            {models.map((model) => (
              <option key={model.slug} value={model.slug}>
                {model.name}
              </option>
            ))}
          </select>
        </div>

        {/* Reset Settings */}
        <button className="text-[var(--accent)] text-sm hover:underline">
          Сбросить настройки
        </button>

        {/* Model Info */}
        {currentModelData && (
          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-medium text-[var(--text-secondary)] mb-2">
                Информация:
              </h4>
              <div className="flex items-start gap-2 p-3 rounded-lg bg-[var(--bg-tertiary)]">
                <Info className="w-4 h-4 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                <p className="text-sm text-[var(--text-secondary)]">
                  {currentModelData.description || 'Мощная языковая модель для различных задач.'}
                </p>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-medium text-[var(--text-secondary)] mb-2">
                Дополнительные возможности:
              </h4>
              <div className="space-y-2">
                {currentModelData.capabilities?.includes('vision') && (
                  <div className="flex items-center gap-2 text-sm">
                    <Check className="w-4 h-4 text-[var(--success)]" />
                    <span className="text-[var(--text-secondary)]">Обработка изображений</span>
                  </div>
                )}
                {currentModelData.supports_streaming && (
                  <div className="flex items-center gap-2 text-sm">
                    <Check className="w-4 h-4 text-[var(--success)]" />
                    <span className="text-[var(--text-secondary)]">Потоковый вывод</span>
                  </div>
                )}
                {currentModelData.capabilities?.includes('function_calling') && (
                  <div className="flex items-center gap-2 text-sm">
                    <Check className="w-4 h-4 text-[var(--success)]" />
                    <span className="text-[var(--text-secondary)]">Вызов функций</span>
                  </div>
                )}
                {!currentModelData.capabilities?.includes('image_generation') && (
                  <div className="flex items-center gap-2 text-sm">
                    <AlertCircle className="w-4 h-4 text-[var(--danger)]" />
                    <span className="text-[var(--text-secondary)]">Генерация изображений</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer - Cost */}
      <div className="p-4 border-t border-[var(--border-color)]">
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-secondary)]">Стоимость:</span>
          <span className="text-[var(--success)] font-semibold">
            {currentModelData?.input_price_per_1k === 0 ? 'Бесплатно' : `~${(currentModelData?.input_price_per_1k * currentModelData?.markup_multiplier * 10).toFixed(4)} кр/запрос`}
          </span>
        </div>
      </div>
    </div>
  );
}