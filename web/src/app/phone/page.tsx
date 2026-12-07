import type { Metadata } from "next";
import { PhoneView } from "@/ui/phone/PhoneView";
import { Footer } from "@/ui/shell/Footer";

export const metadata: Metadata = {
  title: "Your phone, Margin Call",
  description: "Connect the phone Margin Call should ring before Phoenix liquidates your position.",
};

export default function PhonePage() {
  return (
    <>
      <main>
        <PhoneView />
      </main>
      <Footer />
    </>
  );
}
