import FittingDetails from "./fitting-details";

// Static export placeholder — Firebase rewrite serves this for all /fittings/:id paths
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function FittingDetailsPage() {
  return <FittingDetails />;
}
