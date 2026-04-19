import BrideDetails from "./bride-details";

// Static export placeholder — Firebase rewrite serves this for all /brides/:id paths.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function BrideDetailsPage() {
  return <BrideDetails />;
}
