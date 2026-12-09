"use client";

// Dải báo "đang xem LMS như học viên X" — chỉ hiện khi super_admin bật chế độ xem như (lib/auth.ts startViewAs).
// Nằm trên cùng khu dashboard; bấm Thoát là gỡ cờ và tải lại ở /student (tài khoản thật xem phòng học như đội ngũ).
import { Eye, X } from "lucide-react";
import { useCurrentUserState, stopViewAs } from "@/lib/auth";

export function ViewAsStudentBanner() {
  const { user, real } = useCurrentUserState();
  if (!user || !real || user.id === real.id) return null;
  const exit = () => {
    stopViewAs();
    window.location.assign("/student");
  };
  return (
    <div
      role="status"
      className="-mx-4 md:-mx-6 lg:-mx-8 -mt-16 lg:-mt-8 mb-4 pl-16 lg:pl-4 pr-4 py-2 flex items-center gap-3 bg-amber-500/15 border-b border-amber-500/40 text-amber-800 dark:text-amber-200 text-sm"
    >
      <Eye size={16} className="shrink-0" />
      <span className="flex-1 min-w-0 truncate">
        Đang xem như học viên <strong className="font-semibold">{user.full_name}</strong>
        <span className="text-amber-700/70 dark:text-amber-200/60">
          {" "}· {user.email} · tài khoản thật: {real.full_name} · tiến độ video, quiz, bài nộp lúc này sẽ ghi cho {user.full_name}
        </span>
      </span>
      <button
        type="button"
        onClick={exit}
        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/50 hover:bg-amber-500/20 font-medium"
      >
        <X size={14} />
        Thoát
      </button>
    </div>
  );
}
