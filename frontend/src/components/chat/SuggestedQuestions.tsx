'use client';

import { Package, Wallet, ShoppingCart, Search } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

/**
 * Khung GỢI Ý CÂU HỎI — hiện trong chat khi chưa hỏi gì (chỉ có tin chào).
 * Bấm 1 câu → gửi ngay; phần lớn khớp "bot trả lời sẵn" nên trả lời tức thì.
 */

const GROUPS: Array<{ icon: React.ElementType; label: string; color: string; qs: string[] }> = [
  {
    icon: Package, label: 'Tồn kho', color: 'text-navy-700',
    qs: ['Tồn kho hiện tại thế nào?', 'Mã nào sắp hết cần nhập gấp?', 'Vốn đọng đang bao nhiêu?', 'Hàng bán chạy nhất là gì?'],
  },
  {
    icon: Wallet, label: 'Doanh thu', color: 'text-emerald-600',
    qs: ['Doanh thu tháng này thế nào?', 'Doanh thu theo từng kênh?', 'Lời lỗ tháng này ra sao?', 'Doanh số hôm nay?'],
  },
  {
    icon: ShoppingCart, label: 'Nhập / Xả hàng', color: 'text-amber-600',
    qs: ['Nên nhập mã nào?', 'Nên xả mã nào để thu hồi vốn?'],
  },
  {
    icon: Search, label: 'Phân tích & cảnh báo', color: 'text-rose-600',
    qs: ['Có bất thường gì không?', 'Xếp hạng shop bán tốt nhất?', 'Q-ERP là gì?'],
  },
];

export default function SuggestedQuestions({
  onPick, disabled,
}: { onPick: (q: string) => void; disabled?: boolean }) {
  return (
    <div className="animate-fade-in rounded-xl border border-line bg-white/70 p-4 space-y-3.5">
      <p className="text-[12px] font-bold text-navy-500 uppercase tracking-wide">
        Gợi ý câu hỏi — bấm để hỏi nhanh
      </p>
      {GROUPS.map((g) => (
        <div key={g.label}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <g.icon strokeWidth={1.75} className={cn('w-3.5 h-3.5', g.color)} />
            <span className="text-[12px] font-bold text-navy-700">{g.label}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {g.qs.map((q) => (
              <button
                key={q}
                onClick={() => onPick(q)}
                disabled={disabled}
                className="text-[13px] text-left bg-cream hover:bg-navy-800 border border-line hover:border-navy-800 text-navy-700 hover:text-white px-3 py-1.5 rounded-lg transition-all duration-200 disabled:opacity-40"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
