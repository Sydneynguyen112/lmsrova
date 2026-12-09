import { Sidebar } from "@/components/layout/Sidebar";
import { OnboardingGate } from "@/components/shared/OnboardingGate";
import { ViewAsStudentBanner } from "@/components/layout/ViewAsStudentBanner";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="lg:ml-[260px] min-h-screen p-4 md:p-6 lg:p-8 pt-16 lg:pt-8">
        {/* Super admin đang "xem như học viên" → dải báo kèm nút thoát (null khi không bật) */}
        <ViewAsStudentBanner />
        <OnboardingGate>{children}</OnboardingGate>
      </main>
    </div>
  );
}
