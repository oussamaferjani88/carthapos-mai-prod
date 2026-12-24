import mark from '@/assets/logo.svg';
import { cn } from '@/lib/utils';

export default function Logo({ className, light = false }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <img src={mark} alt="" className={cn('size-8 rounded-lg', light && 'ring-1 ring-white/25')} />
      <span className="text-[17px] font-semibold tracking-tight">CarthaPOS</span>
    </span>
  );
}
