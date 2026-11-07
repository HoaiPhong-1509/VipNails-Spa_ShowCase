import { ProtectedRoute } from "../../../components/admin/ProtectedRoute";
import { AdminLayoutShell } from "../../../components/admin/AdminLayoutShell";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ProtectedRoute>
      <AdminLayoutShell>
        {children}
      </AdminLayoutShell>
    </ProtectedRoute>
  );
}
