import { Ending } from "@/ui/home/Ending";
import { Passage } from "@/ui/home/Passage";
import { Thief } from "@/ui/home/Thief";
import { Night } from "@/ui/night/Night";
import { Pricing } from "@/ui/plans/Pricing";
import { Footer } from "@/ui/shell/Footer";

export default function Home() {
  return (
    <>
      <main>
        <Passage>
          <Night />
        </Passage>
        <Thief />
        <Pricing />
        <Ending />
      </main>
      <Footer />
    </>
  );
}
