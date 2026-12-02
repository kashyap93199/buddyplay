import type { ReactNode } from 'react';

type AlertTone = 'info' | 'success' | 'warning' | 'error';

type AlertProps = {
  tone?: AlertTone;
  children: ReactNode;
};

const toneClasses: Record<AlertTone, string> = {
  info: 'border-[rgb(54_200_255/0.22)] bg-[rgb(54_200_255/0.07)] text-[#bceeff]',
  success:
    'border-[rgb(74_222_128/0.22)] bg-[rgb(74_222_128/0.07)] text-[#bbf7d0]',
  warning:
    'border-[rgb(251_191_36/0.24)] bg-[rgb(251_191_36/0.07)] text-[#fde68a]',
  error:
    'border-[rgb(251_113_133/0.24)] bg-[rgb(251_113_133/0.08)] text-[#fecdd3]',
};

export function Alert({ tone = 'info', children }: AlertProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-4 py-3 text-sm leading-6 ${toneClasses[tone]}`}
    >
      {children}
    </div>
  );
}