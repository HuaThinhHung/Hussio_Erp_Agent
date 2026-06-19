'use client';

/** Skeleton hiển thị trong lúc chờ fetch dashboard kênh (~3-5s).
 *  Cấu trúc bắt chước 4 KPI card + header tabs + chart + table.
 */
export default function ChannelDashboardSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">

      {/* Header: month tabs + buttons */}
      <div className="bg-[#1e1e2a] border border-white/10 rounded-md px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <div className="skeleton w-4 h-4 rounded" />
          <div className="skeleton h-4 w-16 rounded" />
          <div className="flex gap-1">
            {[80, 64, 64, 64].map((w, i) => (
              <div key={i} className="skeleton h-7 rounded-md" style={{ width: w }} />
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <div className="skeleton h-8 w-20 rounded-md" />
          <div className="skeleton h-8 w-28 rounded-md" />
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-[#1e1e2a] border border-white/10 rounded-md p-5 space-y-3">
            <div className="flex justify-between items-start">
              <div className="skeleton h-3 w-20 rounded" />
              <div className="skeleton w-8 h-8 rounded-md" />
            </div>
            <div className="skeleton h-8 w-28 rounded mt-2" />
            <div className="skeleton h-3 w-24 rounded" />
          </div>
        ))}
      </div>

      {/* Chart area */}
      <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-5 space-y-3">
        <div className="flex justify-between items-center">
          <div className="space-y-1.5">
            <div className="skeleton h-4 w-48 rounded" />
            <div className="skeleton h-3 w-32 rounded" />
          </div>
          <div className="skeleton h-6 w-16 rounded-full" />
        </div>
        {/* Chart bars */}
        <div className="flex items-end gap-1 h-48 pt-4">
          {Array.from({ length: 30 }).map((_, i) => (
            <div
              key={i}
              className="flex-1 bg-[#272735] rounded-t-sm"
              style={{ height: `${20 + Math.random() * 70}%` }}
            />
          ))}
        </div>
        <div className="flex gap-4 pt-1">
          <div className="skeleton h-3 w-16 rounded" />
          <div className="skeleton h-3 w-16 rounded" />
        </div>
      </div>

      {/* Table / comparison rows */}
      <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-5 space-y-3">
        <div className="skeleton h-4 w-40 rounded mb-4" />
        <div className="overflow-hidden">
          {/* Table header */}
          <div className="grid grid-cols-5 gap-3 pb-2 border-b border-white/10 mb-2">
            {[120, 80, 80, 80, 60].map((w, i) => (
              <div key={i} className="skeleton h-3 rounded" style={{ width: w }} />
            ))}
          </div>
          {/* Table rows */}
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="grid grid-cols-5 gap-3 py-2 border-b border-white/10">
              {[100, 70, 70, 70, 50].map((w, j) => (
                <div key={j} className="skeleton h-3 rounded" style={{ width: w }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
