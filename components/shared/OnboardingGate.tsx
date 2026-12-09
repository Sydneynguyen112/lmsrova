"use client";

// Học viên đi qua các cửa theo thứ tự trước khi vào bất kỳ trang dashboard nào —
// kể cả khi CHƯA được duyệt. Chặn ở layout để gõ thẳng URL cũng không lọt.
//   1. Chưa khai khoá đã đăng ký (PRO/MASTER)      → /choose-course
//   2. Khoá cần bài test (PRO) mà chưa làm          → /onboarding-video → /onboarding
//      (KHÔNG đợi duyệt: làm bài test xong mới chờ duyệt — câu "Ai là mentor của bạn?"
//      trong bài test gán mentor_id, nhờ vậy mentor bên rova-ops mới thấy để duyệt)
//   3. Qua hết → dashboard; chưa được duyệt thì /student hiện popup chờ duyệt.
// Học viên cũ đã làm bài test thì bỏ qua cửa 1, không bắt khai lại.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUserState } from "@/lib/auth";
import { choiceRequiresIntake } from "@/lib/course-choice";
import { signInHref } from "@/lib/return-to";
import { isStaffRole } from "@/lib/staff";

export function OnboardingGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user: currentUser, status, real } = useCurrentUserState();
  // Super admin đang xem như học viên: KHÔNG đẩy sang /choose-course hay /onboarding (sẽ khai / làm bài test
  // thay học viên); thay vào đó báo học viên này đang kẹt ở cửa nào.
  const viewingAs = !!currentUser && !!real && currentUser.id !== real.id;

  // Chưa đăng nhập thì ĐƯA VỀ TRANG ĐĂNG NHẬP, đừng để đứng im.
  // Mọi màn dashboard đều viết `if (!currentUser) return <Đang tải…>`, mà
  // currentUser null cũng chính là trạng thái "chưa đăng nhập" — thiếu chốt này
  // thì người chưa đăng nhập (máy mới, phiên hết hạn) kẹt ở "Đang tải…" vĩnh viễn.
  // Phải đợi status khác "checking", nếu không sẽ đá nhầm người đang đăng nhập.
  // Mang theo ?next= để đăng nhập xong quay lại đúng trang (vd mentor bấm "Phòng học" từ rova-ops —
  // thiếu next thì tài khoản mentor bị đẩy về rova-ops thay vì vào phòng học).
  useEffect(() => {
    if (status !== "signed-out") return;
    router.replace(signInHref(window.location.pathname + window.location.search));
  }, [status, router]);

  // Đội ngũ (mentor / admin) vào xem phòng học — không đi qua các cửa đăng ký / bài test
  const hasSurvey = !!currentUser?.onboarding_survey || isStaffRole(currentUser?.role);
  const needsChoice = !!currentUser && !hasSurvey && !currentUser.requested_course_id;
  // Khoá cần bài test mà chưa làm → làm ngay, chưa duyệt cũng làm
  const pendingIntake =
    !!currentUser &&
    !hasSurvey &&
    !needsChoice &&
    choiceRequiresIntake(currentUser.requested_course_id);

  useEffect(() => {
    if (!currentUser || viewingAs) return;
    if (needsChoice) router.replace("/choose-course");
    else if (pendingIntake) router.replace("/onboarding-video");
  }, [currentUser, viewingAs, needsChoice, pendingIntake, router]);

  if ((needsChoice || pendingIntake) && viewingAs) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <div className="max-w-md text-center space-y-2 text-sm text-muted-foreground">
          <p className="text-foreground font-medium">
            Học viên này chưa qua bước {needsChoice ? "khai khoá đã đăng ký" : "bài test onboarding"}.
          </p>
          <p>
            Nếu đăng nhập thật, học viên sẽ bị đưa sang {needsChoice ? "/choose-course" : "/onboarding-video"}.
            Chế độ xem như không đi tiếp để không khai / làm bài test thay học viên.
          </p>
        </div>
      </div>
    );
  }

  if (needsChoice || pendingIntake) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-gold border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Đang trên đường về /sign-in — đừng vẽ children, chúng sẽ lại kẹt "Đang tải…".
  if (status === "signed-out") return null;

  return <>{children}</>;
}
