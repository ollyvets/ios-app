import AdminSalonDetails from "./admin-salon-details";

// Static export placeholder — Firebase rewrite serves this for all /admin/:id paths.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function AdminSalonDetailPage() {
  return <AdminSalonDetails />;
}
