import { CrashIt } from "@/ui/home/CrashIt";
import { Ending } from "@/ui/home/Ending";
import { Passage } from "@/ui/home/Passage";
import { Thief } from "@/ui/home/Thief";
import { Night } from "@/ui/night/Night";
import { Footer } from "@/ui/shell/Footer";

export default function Home() {
  return (
    <>
      <main>
        <Passage>
          <Night />
        </Passage>
        <CrashIt />
        <Thief />
        <Ending />
      </main>
      <Footer />
    </>
  );
}
