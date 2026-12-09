"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const STORAGE_KEY = "rova_current_user_id";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: "admin" | "mentor" | "student" | "super_admin";
  mentor_id: string | null;
  avatar_url: string | null;
  classification: string | null;
  risk_tag: string | null;
  discord_handle: string | null;
  last_active_date: string;
  created_at: string;
  onboarding_survey?: OnboardingSurvey | null;
  onboarding_video_seconds?: number;
  onboarding_video_position?: number;
  onboarding_video_watched_at?: string | null;
  learning_pace?: "fast" | "steady" | null;
  tier?: "pro" | "pro_graduate" | "master" | "master_certified";
  show_full_name?: boolean;
  is_anonymous?: boolean;
  // Khoá học viên tự khai đã đăng ký (PRO/MASTER) — xem lib/course-choice.ts
  requested_course_id?: string | null;
  requested_course_at?: string | null;
}

export interface OnboardingSurvey {
  answers: Record<string, { score: number; answer: string } | string>;
  total_score: number;
  has_any_one: boolean;
  classification: string;
  completed_at: string;
}

export function signIn(userId: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, userId);
}

export async function signOut() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
  await supabase.auth.signOut();
}

export function getStoredUserId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(STORAGE_KEY);
}

// ─── XEM LMS NHƯ MỘT HỌC VIÊN (chỉ super_admin) ───
// Super admin chọn một học viên ở sidebar → app chạy y như học viên đó đang đăng nhập (khoá học, bài học,
// lộ trình, việc cần làm, hồ sơ...) để soát lỗi giao diện. Chỉ là cờ trong localStorage của trình duyệt;
// chỉ có hiệu lực khi phiên Supabase đang đăng nhập là super_admin (resolveViewAs kiểm tra lại mỗi lần tải).
// Lưu ý: những gì GHI trong lúc này (tiến độ xem video, quiz, bài nộp, form) đứng tên học viên đang xem.
const VIEW_AS_KEY = "rova_view_as_student_id";

export function getViewAsId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(VIEW_AS_KEY);
}

export function startViewAs(profileId: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(VIEW_AS_KEY, profileId);
}

export function stopViewAs() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(VIEW_AS_KEY);
}

export function canViewAs(user: Pick<Profile, "role"> | null | undefined): boolean {
  return user?.role === "super_admin";
}

/**
 * Áp chế độ "xem như": tài khoản thật là super_admin và đang chọn một học viên → trả hồ sơ học viên đó.
 * Còn lại trả hồ sơ thật. Cờ trỏ vào hồ sơ không còn / không phải học viên → tự gỡ.
 */
export async function resolveViewAs(real: Profile | null): Promise<Profile | null> {
  const targetId = getViewAsId();
  if (!real || !targetId) return real;
  if (!canViewAs(real) || targetId === real.id) { stopViewAs(); return real; }
  const { data } = await supabase.from("profiles").select("*").eq("id", targetId).single();
  if (!data || (data as Profile).role !== "student") { stopViewAs(); return real; }
  return data as Profile;
}

/**
 * Sign in with Google via Supabase OAuth
 */
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: typeof window !== "undefined"
        ? `${window.location.origin}/auth/callback`
        : undefined,
    },
  });
  if (error) throw error;
}

/**
 * Đăng ký tài khoản mới: tạo Supabase Auth user trước, rồi tạo profile dùng chính auth user id.
 * Trả về profile + cờ needsEmailConfirm (true khi project bật email confirmation nên chưa có session).
 * Ném Error message tiếng Việt nếu thất bại.
 */
export async function signUpWithPassword(input: {
  full_name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ profile: Profile; needsEmailConfirm: boolean }> {
  const email = input.email.trim().toLowerCase();

  const { data: existing } = await supabase
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existing) throw new Error("Email đã tồn tại. Hãy đăng nhập.");

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password: input.password,
  });
  if (authError) {
    const msg = authError.message.toLowerCase();
    if (msg.includes("already registered") || msg.includes("already been registered")) {
      throw new Error("Email đã tồn tại. Hãy đăng nhập.");
    }
    if (msg.includes("password")) {
      throw new Error("Mật khẩu chưa đủ mạnh — tối thiểu 8 ký tự.");
    }
    if (msg.includes("invalid") && msg.includes("email")) {
      throw new Error("Email không hợp lệ.");
    }
    throw new Error("Không thể tạo tài khoản. Thử lại sau.");
  }

  // Khi bật email confirmation, Supabase trả user rỗng identities thay vì báo lỗi trùng.
  if (authData.user && authData.user.identities?.length === 0) {
    throw new Error("Email đã tồn tại. Hãy đăng nhập.");
  }
  const userId = authData.user?.id;
  if (!userId) throw new Error("Không thể tạo tài khoản. Thử lại sau.");

  const { data: profile, error: insertError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: userId,
        full_name: input.full_name,
        email,
        phone: input.phone,
        role: "student",
        classification: "newbie",
        risk_tag: "normal",
      },
      { onConflict: "id" }
    )
    .select()
    .single();

  if (insertError || !profile) {
    throw new Error("Đã tạo tài khoản nhưng chưa lưu được hồ sơ — liên hệ ROVA");
  }

  const needsEmailConfirm = !authData.session;
  if (!needsEmailConfirm) signIn(profile.id);
  return { profile: profile as Profile, needsEmailConfirm };
}

/**
 * Sign in with email + password qua Supabase Auth (tài khoản thật, gồm cả tài khoản import).
 * Trả về profile nếu thành công, ném Error message tiếng Việt nếu sai.
 */
export async function signInWithPassword(email: string, password: string): Promise<Profile> {
  const normalizedEmail = email.trim().toLowerCase();
  const { error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });
  if (error) {
    const code = error.code ?? "";
    const msg = error.message.toLowerCase();
    if (code === "invalid_credentials" || msg.includes("invalid login credentials")) {
      // Supabase báo chung "sai email hoặc mật khẩu" — tách ra bằng cách xem email đã có hồ sơ chưa
      // (trang đăng ký vốn đã báo "Email đã tồn tại" nên không lộ thêm thông tin gì).
      const { data: existing } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", normalizedEmail)
        .limit(1);
      if (existing && existing.length > 0) {
        throw new Error('Sai mật khẩu. Kiểm tra lại, hoặc bấm "Quên mật khẩu?" để đặt lại.');
      }
      throw new Error('Email này chưa có tài khoản ROVA. Kiểm tra lại email hoặc bấm "Đăng ký miễn phí".');
    }
    if (code === "email_not_confirmed" || msg.includes("not confirmed")) {
      throw new Error("Tài khoản chưa được kích hoạt. Nhắn ROVA để được kích hoạt ngay, hoặc đăng nhập bằng Google.");
    }
    if (code.includes("rate_limit") || error.status === 429) {
      throw new Error("Bạn thử quá nhiều lần. Đợi vài phút rồi đăng nhập lại.");
    }
    if (code === "user_banned") {
      throw new Error("Tài khoản đang bị tạm khoá — liên hệ ROVA.");
    }
    console.error("signInWithPassword error:", error);
    throw new Error("Không đăng nhập được, thử lại sau");
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("email", email.trim().toLowerCase())
    .single();
  if (!profile) throw new Error("Tài khoản chưa có hồ sơ học viên — liên hệ ROVA");
  signIn(profile.id);
  return profile as Profile;
}

export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
  if (error) throw new Error("Không gửi được email đặt lại mật khẩu");
}

/**
 * @deprecated Đường đăng nhập KHÔNG mật khẩu — chỉ giữ cho code cũ compile, không dùng nữa.
 */
export async function signInWithEmail(email: string) {
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("email", email.trim().toLowerCase())
    .single();

  if (!profile) return null;

  signIn(profile.id);
  return profile as Profile;
}

/**
 * After Google OAuth callback, ensure a profile exists in our profiles table.
 * If new user → create profile with role "student".
 * Returns the profile.
 */
export async function ensureProfile(): Promise<{ profile: Profile; isNewUser: boolean } | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  // Check if profile already exists
  const { data: existing } = await supabase
    .from("profiles")
    .select("*")
    .eq("email", user.email)
    .single();

  if (existing) {
    signIn(existing.id);
    return { profile: existing as Profile, isNewUser: false };
  }

  // Create new profile for Google user
  // Google returns given_name (tên) and family_name (họ)
  // Vietnamese format: Họ + Tên → family_name + given_name
  const givenName = user.user_metadata?.given_name || "";
  const familyName = user.user_metadata?.family_name || "";
  const fullName = familyName && givenName
    ? `${familyName} ${givenName}`
    : user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Học viên";

  const { data: newProfile, error: insertError } = await supabase
    .from("profiles")
    .insert({
      full_name: fullName,
      email: user.email!,
      avatar_url: user.user_metadata?.avatar_url || null,
      role: "student",
      classification: "newbie",
      risk_tag: "normal",
    })
    .select()
    .single();

  if (insertError) {
    console.error("ensureProfile insert error:", insertError);
    // Profile may already exist with different casing — retry lookup
    const { data: retryProfile } = await supabase
      .from("profiles")
      .select("*")
      .ilike("email", user.email!)
      .single();
    if (retryProfile) {
      signIn(retryProfile.id);
      return { profile: retryProfile as Profile, isNewUser: false };
    }
    return null;
  }

  if (newProfile) {
    signIn(newProfile.id);
    return { profile: newProfile as Profile, isNewUser: true };
  }

  return null;
}

/**
 * Hook lấy người dùng đang đăng nhập. CHỈ tin phiên Supabase Auth thật.
 *
 * Trước đây có đường dự phòng: không có phiên thì lấy id trong localStorage rồi
 * nạp hồ sơ theo id đó. Bỏ đi vì hai lý do:
 *   1. Bảo mật — ai sửa được localStorage là tự khai mình thành người khác.
 *   2. Sau khi chạy supabase-rls-content-hardening.sql, người không có phiên
 *      thật mang vai anon nên MỌI thao tác ghi đều bị từ chối. Giữ đường dự
 *      phòng thì họ trông như đã đăng nhập nhưng tiến độ học âm thầm không lưu
 *      được — hỏng kiểu im lặng, tệ hơn là bắt đăng nhập lại.
 *
 * Hệ quả: học viên nào còn id cũ trong localStorage mà phiên đã hết hạn sẽ bị
 * coi là chưa đăng nhập và phải đăng nhập lại một lần. Đây là đánh đổi có chủ ý.
 */
export function useCurrentUser(_fallbackRole: string | null = null): Profile | null {
  return useCurrentUserState().user;
}

/** "checking" = đang hỏi Supabase, chưa biết gì · "signed-out" = đã hỏi xong, không có ai */
export type AuthStatus = "checking" | "signed-in" | "signed-out";

/**
 * Bản đầy đủ của useCurrentUser, có kèm TRẠNG THÁI.
 *
 * Vì sao cần: useCurrentUser trả null cho CẢ HAI trường hợp "đang kiểm tra" và
 * "chưa đăng nhập". Các màn dashboard viết `if (!currentUser) return <Đang tải…>`
 * nên người chưa đăng nhập bị kẹt ở màn "Đang tải…" vĩnh viễn thay vì được đưa
 * về trang đăng nhập. OnboardingGate dùng status này để đẩy đúng chỗ.
 */
/**
 * `user` là hồ sơ ĐANG DÙNG (super_admin bật "xem như học viên" thì là hồ sơ học viên đó);
 * `real` là hồ sơ thật đang đăng nhập — khác `user` khi đang xem như người khác.
 */
export function useCurrentUserState(): { user: Profile | null; status: AuthStatus; real: Profile | null } {
  const [user, setUser] = useState<Profile | null>(null);
  const [real, setReal] = useState<Profile | null>(null);
  const [status, setStatus] = useState<AuthStatus>("checking");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      // getSession() đọc từ bộ nhớ máy, KHÔNG gọi mạng. Dùng nó để quyết định
      // "chưa đăng nhập", tránh việc mạng chập chờn làm getUser() trả rỗng rồi
      // đá oan người đang đăng nhập về trang đăng nhập.
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY);
        if (!cancelled) {
          setUser(null);
          setStatus("signed-out");
        }
        return;
      }

      const { data: { user: authUser } } = await supabase.auth.getUser();
      if (authUser?.email && !cancelled) {
        const { data } = await supabase
          .from("profiles")
          .select("*")
          .eq("email", authUser.email)
          .single();
        if (!cancelled && data) {
          localStorage.setItem(STORAGE_KEY, data.id);
          const effective = await resolveViewAs(data as Profile);
          if (cancelled) return;
          setReal(data as Profile);
          setUser(effective);
          setStatus("signed-in");
          return;
        }
      }

      // Không có phiên Supabase hợp lệ = chưa đăng nhập. Dọn luôn id cũ để lần
      // sau không còn gì gợi ý là đang đăng nhập.
      if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY);
      if (!cancelled) {
        setUser(null);
        setStatus("signed-out");
      }
    }

    load();

    // Listen for auth state changes (login/logout)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      load();
    });

    // Listen for profile-updated event (vd: avatar đổi từ ProfileEditor)
    const onProfileUpdate = () => load();
    if (typeof window !== "undefined") {
      window.addEventListener("rova:profile-updated", onProfileUpdate);
    }

    return () => {
      cancelled = true;
      subscription.unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("rova:profile-updated", onProfileUpdate);
      }
    };
  }, []);

  return { user, status, real };
}
