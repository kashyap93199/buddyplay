import type { ReactNode } from 'react';

type AlertTone = 'info' | 'success' | 'warning' | 'error';

type AlertProps = {
  tone?: AlertTone;
  children: ReactNode;
};

// Light theme: tinted surface with dark text, readable on the cream district background.
const toneClasses: Record<AlertTone, string> = {
  info: 'border-[rgb(36_87_232/0.22)] bg-[rgb(36_87_232/0.07)] text-[#0c3a8a]',
  success:
    'border-[rgb(22_163_74/0.26)] bg-[rgb(74_222_128/0.14)] text-[#14532d]',
  warning:
    'border-[rgb(217_119_6/0.28)] bg-[rgb(251_191_36/0.16)] text-[#78350f]',
  error:
    'border-[rgb(225_29_72/0.26)] bg-[rgb(251_113_133/0.14)] text-[#9f1239]',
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