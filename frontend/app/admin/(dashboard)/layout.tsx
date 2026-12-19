import { ProtectedRoute } from "../../../components/admin/ProtectedRoute";
import { AdminLayoutShell } from "../../../components/admin/AdminLayoutShell";

const ADMIN_THEME_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("vip-admin-theme")==="dark"){document.documentElement.setAttribute("data-admin-theme","dark");}}catch(e){}})();`;

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: ADMIN_THEME_INIT_SCRIPT }} />
      <ProtectedRoute>
        <AdminLayoutShell>
          {children}
        </AdminLayoutShell>
      </ProtectedRoute>
    </>
  );
}
