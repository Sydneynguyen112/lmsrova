"use client";

// Ô "Xem như học viên…" ở cuối sidebar — chỉ super_admin thấy (lib/auth.ts canViewAs). Gõ tên / email / SĐT
// (≥ 2 ký tự) là tìm trong hồ sơ học viên, bấm một người là tải lại app y như người đó đang đăng nhập.
import { useEffect, useState } from "react";
import { Eye, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { startViewAs, type Profile } from "@/lib/auth";

type Hit = Pick<Profile, "id" | "full_name" | "email" | "phone">;

export function ViewAsStudentPicker() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      const like = `%${q.replace(/[%_,]/g, " ")}%`;
      const { data } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone")
        .eq("role", "student")
        .or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`)
        .order("full_name")
        .limit(12);
      if (!cancelled) {
        setHits((data ?? []) as Hit[]);
        setSearching(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const shownHits = query.trim().length >= 2 ? hits : [];

  const pick = (id: string) => {
    startViewAs(id);
    // Tải lại cả trang: mọi hook đọc hồ sơ (useCurrentUser / useCurrentUserState) lấy hồ sơ học viên
    window.location.assign("/student");
  };

  return (
    <div className="px-3 py-2 rounded-xl bg-sidebar-accent space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-sidebar-foreground/70">
        <Eye size={14} className="shrink-0 text-gold" />
        <span>Xem như học viên</span>
      </div>
      <div className="relative">
        <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-sidebar-foreground/40" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tên, email hoặc SĐT…"
          className="w-full pl-7 pr-2 py-1.5 rounded-lg bg-background/60 border border-sidebar-border text-xs text-sidebar-foreground outline-none focus:border-gold/50"
        />
      </div>
      {query.trim().length >= 2 && (
        <ul className="max-h-48 overflow-y-auto space-y-0.5">
          {searching && shownHits.length === 0 && (
            <li className="px-2 py-1 text-xs text-sidebar-foreground/50">Đang tìm…</li>
          )}
          {!searching && shownHits.length === 0 && (
            <li className="px-2 py-1 text-xs text-sidebar-foreground/50">Không thấy học viên nào</li>
          )}
          {shownHits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => pick(h.id)}
                className="w-full text-left px-2 py-1 rounded-lg hover:bg-gold/15 text-xs"
                title={`Xem LMS như ${h.full_name}`}
              >
                <div className="font-medium text-sidebar-foreground truncate">{h.full_name}</div>
                <div className="text-sidebar-foreground/50 truncate">{h.email}{h.phone ? ` · ${h.phone}` : ""}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
