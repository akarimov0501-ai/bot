import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'outline' | 'ghost' | 'soft';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  children: ReactNode;
}

const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'min-h-[40px] px-3.5 py-2 text-xs',
  md: 'min-h-[44px] px-4 py-2.5 text-sm',
  lg: 'min-h-[48px] px-5 py-3.5 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  block = false,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none rounded-[var(--shop-radius)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--shop-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--shop-bg)]';

  const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_8px_24px_-6px_var(--shop-primary-glow)] hover:brightness-110',
    outline:
      'border border-[var(--shop-primary)] text-[var(--shop-primary-text)] bg-transparent hover:bg-[var(--shop-primary-soft)]',
    ghost: 'bg-transparent text-[var(--shop-text)] hover:bg-[var(--shop-surface-2)]',
    soft: 'bg-[var(--shop-primary-soft)] text-[var(--shop-primary-text)] border border-transparent hover:border-[var(--shop-primary)]',
  };

  return (
    <button
      className={`${base} ${sizeClasses[size]} ${variantClasses[variant]} ${
        block ? 'w-full' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
