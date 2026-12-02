import { useId, type InputHTMLAttributes } from 'react';

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  helperText?: string;
  error?: string;
};

export function Input({
  label,
  helperText,
  error,
  id,
  className = '',
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const describedBy = error ? errorId : helperText ? helperId : undefined;

  return (
    <div className="w-full">
      <label
        htmlFor={inputId}
        className="mb-2 block text-sm font-semibold text-[var(--color-bp-text)]"
      >
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`bp-input ${className}`}
        {...props}
      />
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="mt-2 text-sm text-[var(--color-bp-danger)]"
        >
          {error}
        </p>
      ) : helperText ? (
        <p
          id={helperId}
          className="mt-2 text-sm text-[var(--color-bp-subtle)]"
        >
          {helperText}
        </p>
      ) : null}
    </div>
  );
}