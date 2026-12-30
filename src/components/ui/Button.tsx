import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle-danger';
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const PRIMARY =
  'bg-teal-deep text-[#effaf6] font-semibold hover:bg-teal-deep-hover active:bg-teal-deep-active shadow-[0_10px_28px_-14px_rgb(31_122_112/0.55),inset_0_1px_0_rgb(255_255_255/0.25)]';

const VARIANTS: Record<Variant, string> = {
  primary: PRIMARY,
  secondary:
    'border border-line bg-white/[0.04] text-fg hover:border-line-strong hover:bg-white/[0.07] active:bg-white/[0.09]',
  ghost: 'text-fg-2 hover:bg-white/[0.06] hover:text-fg active:bg-white/[0.09]',
  danger: 'bg-negative text-[#220e0c] font-semibold hover:bg-[#e9a59e] active:bg-[#c97f78]',
  'subtle-danger': 'text-negative/90 hover:bg-negative/12 hover:text-negative',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 gap-1.5 rounded-lg px-3.5 text-[13px]',
  md: 'h-11 gap-2 rounded-xl px-4.5 text-sm',
  lg: 'h-12 gap-2 rounded-xl px-5 text-[15px]',
  icon: 'size-11 rounded-xl',
  'icon-sm': 'size-9 rounded-lg',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
