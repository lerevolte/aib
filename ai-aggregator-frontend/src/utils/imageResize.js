/**
 * Сжимает изображение до разумных размеров перед отправкой на бэкенд.
 * Сохраняет пропорции. Возвращает base64 (как File-совместимую строку).
 *
 * @param {File} file - исходный файл
 * @param {Object} options
 * @param {number} options.maxWidth - макс ширина (default 2048)
 * @param {number} options.maxHeight - макс высота (default 2048)
 * @param {number} options.quality - 0-1, качество JPEG (default 0.9)
 * @returns {Promise<string>} base64-строка вида "data:image/jpeg;base64,..."
 */
export async function resizeImageToBase64(file, options = {}) {
  const {
    maxWidth = 2048,
    maxHeight = 2048,
    quality = 0.9,
  } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;

        // Ресайзим с сохранением пропорций
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        // JPEG обычно намного меньше PNG для фото
        const base64 = canvas.toDataURL('image/jpeg', quality);
        resolve(base64);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Аналогично, но возвращает Blob вместо base64 (удобно для FormData).
 */
export async function resizeImageToBlob(file, options = {}) {
  const {
    maxWidth = 2048,
    maxHeight = 2048,
    quality = 0.9,
  } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;

        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => blob ? resolve(blob) : reject(new Error('Blob conversion failed')),
          'image/jpeg',
          quality
        );
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}