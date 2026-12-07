"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  BookOpen,
  CheckCircle2,
  FileText,
  ChevronRight,
  Sparkles,
  MessageCircle,
  XCircle,
  Clock,
} from "lucide-react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { shownProgressPct } from "@/lib/api-student";
import { formatPrice } from "@/lib/utils";
import { useCurrentUser } from "@/lib/auth";
import { isStaffRole } from "@/lib/staff";
import { getSubmissionsByUser } from "@/lib/api";
import { PageTransition } from "@/components/shared/PageTransition";
import { LockedFeature } from "@/components/shared/LockedFeature";
import { PendingApprovalModal } from "@/components/shared/PendingApprovalModal";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { DailyTodoCard } from "@/components/student/DailyTodoCard";
import { IntakeResultCard } from "@/components/intake/IntakeResultCard";
import { PulseCard } from "@/components/social/PulseCard";
import { BadgeShelf } from "@/components/social/BadgeShelf";

interface Course {
  id: string;
  title: string;
  description: string;
  price: number | null;
  price_label: string | null;
  thumbnail_url: string | null;
  total_lessons: number;
  total_duration_sec: number;
}

interface Enrollment {
  id: string;
  course_id: string;
  status: string;
  progress_pct: number;
  enrolled_at: string;
}

interface SubmissionRow {
  id: string;
  assignment_id: string;
  user_id: string;
  annotated_image_urls: string[] | null;
  mentor_feedback: string | null;
  graded_at: string | null;
  submitted_at: string;
}

// ── Quotes động lực ──
const quotes = [
  { text: "Kỷ luật là cầu nối giữa mục tiêu và thành quả.", author: "Jim Rohn" },
  { text: "Thị trường không thưởng cho sự cố gắng, mà thưởng cho sự kiên nhẫn.", author: "Jesse Livermore" },
  { text: "Thành công trong trading đến từ việc quản lý rủi ro, không phải tìm kiếm lợi nhuận.", author: "Paul Tudor Jones" },
  { text: "Đừng tìm kim ở đáy biển. Hãy chờ nó trôi vào bờ.", author: "Mark Minervini" },
  { text: "Trader giỏi không phải người đúng nhiều nhất, mà là người thua ít nhất.", author: "George Soros" },
  { text: "Kế hoạch giao dịch là la bàn, cảm xúc là bão — hãy giữ chặt la bàn.", author: "ROVA" },
  { text: "Mỗi lệnh thua là một bài học, nếu bạn chịu mở mắt nhìn.", author: "ROVA" },
  { text: "Sự kiên nhẫn không phải là khả năng chờ đợi, mà là cách bạn hành xử trong khi chờ.", author: "Joyce Meyer" },
  { text: "Khi bạn cảm thấy muốn bỏ cuộc, hãy nhớ lý do bạn bắt đầu.", author: "Unknown" },
  { text: "Thị trường luôn đúng. Nhiệm vụ của trader là lắng nghe.", author: "Ed Seykota" },
  { text: "Đơn giản hoá hệ thống, phức tạp hoá kỷ luật.", author: "ROVA" },
  { text: "Không có phương pháp hoàn hảo, chỉ có phương pháp phù hợp với bạn.", author: "ROVA" },
];

function getDailyQuote() {
  const today = new Date();
  const dayOfYear = Math.floor(
    (today.getTime() - new Date(today.getFullYear(), 0, 0).getTime()) / 86400000
  );
  return quotes[dayOfYear % quotes.length];
}

export default function StudentDashboardPage() {
  const currentUser = useCurrentUser("student");
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [mySubmissions, setMySubmissions] = useState<SubmissionRow[]>([]);
  const [roadmapCourseIds, setRoadmapCourseIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) return;

    async function load() {
      const [{ data: c }, { data: e }, submissions, { data: rs }] = await Promise.all([
        supabase.from("courses").select("*").order("created_at"),
        supabase.from("enrollments").select("*").eq("user_id", currentUser!.id),
        getSubmissionsByUser(currentUser!.id),
        supabase.from("roadmap_stages").select("course_id"),
      ]);
      setCourses((c || []) as Course[]);
      setEnrollments((e || []) as Enrollment[]);
      setRoadmapCourseIds(new Set((rs || []).map((r) => r.course_id as string)));
      setMySubmissions(submissions as unknown as SubmissionRow[]); // dòng nhẹ (getSubmissionsByUser), không kéo ảnh

      setLoading(false);
    }

    load();
  }, [currentUser]);

  if (!currentUser || loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-muted-foreground">Đang tải...</div>
      </div>
    );
  }

  const activeEnrollments = enrollments.filter((e) => e.status === "active" || e.status === "completed");
  const enrolledCourseIds = new Set(enrollments.map((e) => e.course_id));
  const unenrolledCourses = courses.filter((c) => !enrolledCourseIds.has(c.id));
  const hasEnrollments = activeEnrollments.length > 0;
  // Thẻ "Việc cần làm" bám theo khoá có lộ trình đang học (vd 3 HỘP PRO), không lấy bừa khoá đầu tiên
  // DB trả về — học viên ghi danh thêm khoá không lộ trình (Tradingview) trước đây có thể bị hiện nhầm
  // khoá đó, cuối lộ trình không thấy mục Form Feedback. Cùng hạng thì lấy khoá ghi danh gần nhất.
  const todoRank = (e: Enrollment) =>
    (roadmapCourseIds.has(e.course_id) ? 2 : 0) + (e.status === "active" ? 1 : 0);
  const todoEnrollment = [...activeEnrollments].sort(
    (a, b) => todoRank(b) - todoRank(a) || b.enrolled_at.localeCompare(a.enrolled_at)
  )[0];

  // Đội ngũ (mentor / admin) chưa ghi danh khoá nào: không phải học viên chờ duyệt → chỉ đường sang Phòng học
  if (!hasEnrollments && isStaffRole(currentUser.role)) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center p-6">
        <p className="text-muted-foreground">
          Tài khoản đội ngũ ROVA — mọi khoá học, bài tập và form đều mở sẵn ở Phòng học.
        </p>
        <Link href="/student/courses">
          <Button className="bg-gold hover:bg-gold/90 text-black font-semibold">Vào Phòng học</Button>
        </Link>
      </div>
    );
  }

  if (!hasEnrollments) {
    return (
      <>
        <LockedFeature
          title="Dashboard"
          description="Dashboard học tập sẽ được mở khi bạn đăng ký khoá học."
        />
        <PendingApprovalModal
          email={currentUser.email}
          fullName={currentUser.full_name}
          requestedCourseId={currentUser.requested_course_id}
        />
      </>
    );
  }

  // ── Submissions stats ──
  const totalSubmitted = mySubmissions.length;
  const gradedSubmissions = mySubmissions.filter((s) => s.graded_at);
  const totalGraded = gradedSubmissions.length;
  const pendingSubmissions = totalSubmitted - totalGraded;
  // "Đúng" = graded + có annotated_image_urls (mentor confirmed), "Sai" = graded + có feedback sửa
  const correctCount = gradedSubmissions.filter((s) => s.annotated_image_urls && s.annotated_image_urls.length > 0).length;
  const incorrectCount = totalGraded - correctCount;

  const dailyQuote = getDailyQuote();

  return (
    <PageTransition>
      <div className="space-y-6 p-6">
        {/* Welcome */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h1 className="text-2xl font-bold">
            Xin chào,{" "}
            <span className="gold-gradient-text">{currentUser.full_name}</span>!
          </h1>
          <p className="text-muted-foreground mt-1 italic">
            &ldquo;{dailyQuote.text}&rdquo;{" "}
            <span className="text-gold not-italic font-medium">— {dailyQuote.author}</span>
          </p>
        </motion.div>

        {/* ── Nhịp học (todolist hôm nay) + Kết quả bài test đầu vào — cạnh nhau ── */}
        {/* Nếu chưa có kết quả test (thẻ trả về null) thì thẻ nhịp học tự chiếm trọn hàng */}
        <motion.div
          className="grid grid-cols-1 md:grid-cols-2 gap-4 md:[&>*:only-child]:col-span-2"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.03 }}
        >
          <DailyTodoCard user={currentUser} courseId={todoEnrollment.course_id} />
          <IntakeResultCard userId={currentUser.id} />
        </motion.div>

        {/* ── Chuỗi học + Cộng đồng — cạnh nhau ── */}
        {/* Radar năng lực đã ẩn (chưa có dữ liệu) — bật lại khi làm xong biểu đồ */}
        <motion.div
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
        >
          <PulseCard userId={currentUser.id} />
        </motion.div>

        {/* ── Stats Row: Courses + Submissions ── */}
        <motion.div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <Card>
            <CardContent className="py-4 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gold/10 mx-auto">
                <BookOpen className="h-4 w-4 text-gold" />
              </div>
              <p className="text-2xl font-bold mt-2">{activeEnrollments.length}</p>
              <p className="text-[11px] text-muted-foreground">Khoá đang học</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 mx-auto">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-bold mt-2">
                {Math.round(activeEnrollments.reduce((s, e) => s + shownProgressPct(e.status, e.progress_pct), 0) / activeEnrollments.length || 0)}%
              </p>
              <p className="text-[11px] text-muted-foreground">Tiến độ</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/10 mx-auto">
                <FileText className="h-4 w-4 text-blue-500" />
              </div>
              <p className="text-2xl font-bold mt-2">{totalSubmitted}</p>
              <p className="text-[11px] text-muted-foreground">Bài đã nộp</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 mx-auto">
                <Clock className="h-4 w-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold mt-2">{pendingSubmissions}</p>
              <p className="text-[11px] text-muted-foreground">Chờ chấm</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 mx-auto">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-bold mt-2 text-emerald-600 dark:text-emerald-400">{correctCount}</p>
              <p className="text-[11px] text-muted-foreground">Bài đúng</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-4 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-500/10 mx-auto">
                <XCircle className="h-4 w-4 text-red-500" />
              </div>
              <p className="text-2xl font-bold mt-2 text-red-600 dark:text-red-400">{incorrectCount}</p>
              <p className="text-[11px] text-muted-foreground">Cần sửa</p>
            </CardContent>
          </Card>
        </motion.div>

        {/* ── Active courses — full width ── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="space-y-3"
        >
          <h2 className="text-lg font-semibold text-gold flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            Khoá học đang học
          </h2>
          {activeEnrollments.map((enrollment) => {
            const course = courses.find((c) => c.id === enrollment.course_id);
            if (!course) return null;
            return (
              <Link
                key={enrollment.id}
                href={`/student/courses/${course.id}`}
                className="block"
              >
                <Card className="hover:border-gold/40 transition-all">
                  <CardContent className="flex items-center gap-4 py-5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold/10">
                      <BookOpen className="h-6 w-6 text-gold" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-foreground">{course.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{course.description}</p>
                      <div className="flex items-center gap-3 mt-2">
                        <Progress value={shownProgressPct(enrollment.status, enrollment.progress_pct)} className="flex-1" />
                        <span className="text-xs text-gold font-medium w-10 text-right">
                          {Math.round(shownProgressPct(enrollment.status, enrollment.progress_pct))}%
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </motion.div>

        {/* ── Unenrolled courses — 2 columns ── */}
        {unenrolledCourses.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="space-y-3"
          >
            <h2 className="text-lg font-semibold text-gold flex items-center gap-2">
              <Sparkles className="h-5 w-5" /> Khoá học khác
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {unenrolledCourses.map((course) => (
                <Card key={course.id} className="hover:border-gold/40 transition-all">
                  <CardContent className="space-y-3">
                    <div>
                      <p className="font-semibold text-foreground">{course.title}</p>
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{course.description}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-border">
                      <p className="text-lg font-bold text-gold">
                        {course.price ? formatPrice(course.price) : course.price_label}
                      </p>
                      <Link href="https://m.me/rova" target="_blank">
                        <Button size="sm" variant="outline" className="border-gold/50 text-gold">
                          <MessageCircle className="h-3.5 w-3.5 mr-1" /> Tư vấn
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </motion.div>
        )}

        {/* ── Tủ huy hiệu — cuối trang, không che việc kế tiếp ── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <BadgeShelf userId={currentUser.id} compact />
        </motion.div>
      </div>
    </PageTransition>
  );
}
