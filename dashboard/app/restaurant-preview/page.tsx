import type { Metadata } from "next";
import { RestaurantDashboardPreview } from "./RestaurantDashboardPreview";

export const metadata: Metadata = {
  title: "Restaurant Dashboard Preview | VoxRelay",
  description: "Vizualni prototip VoxRelay restaurant dashboarda."
};

export default function RestaurantPreviewPage() {
  return <RestaurantDashboardPreview />;
}
