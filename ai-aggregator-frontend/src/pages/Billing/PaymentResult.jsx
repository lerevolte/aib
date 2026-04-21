import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle, XCircle, Loader2 } from 'lucide-react';
import useAuthStore from '../../store/authStore';
import Layout from '../../components/Layout/Layout';

export default function PaymentResult() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { fetchUser } = useAuthStore();
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    const checkPayment = async () => {
      // Даём время на обработку Result URL
      await new Promise(resolve => setTimeout(resolve, 2000));
      await fetchUser();
      
      const isFail = window.location.pathname.includes('fail');
      setStatus(isFail ? 'failed' : 'success');
    };
    
    checkPayment();
  }, []);

  return (
    <Layout>
      <div className="max-w-md mx-auto mt-20">
        <div className="card text-center py-12">
          {status === 'loading' && (
            <>
              <Loader2 className="w-16 h-16 animate-spin text-[var(--accent)] mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                Проверяем платёж...
              </h2>
            </>
          )}

          {status === 'success' && (
            <>
              <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
                Оплата успешна!
              </h2>
              <p className="text-[var(--text-muted)] mb-6">Кредиты зачислены на ваш баланс</p>
              <button onClick={() => navigate('/billing')} className="btn btn-primary">
                Перейти к балансу
              </button>
            </>
          )}

          {status === 'failed' && (
            <>
              <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
                Оплата не завершена
              </h2>
              <p className="text-[var(--text-muted)] mb-6">Попробуйте ещё раз</p>
              <button onClick={() => navigate('/billing')} className="btn btn-secondary">
                Вернуться
              </button>
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}