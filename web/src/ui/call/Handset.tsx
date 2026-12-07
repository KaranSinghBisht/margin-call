import { HANDSET, HANDSET_DOWN } from "../brand/glyphs";
import { Pixels } from "../brand/Pixels";

/** A telephone handset: lifted to answer, lying down to hang up. */
export const Handset = ({ down = false }: { down?: boolean }) => <Pixels glyph={down ? HANDSET_DOWN : HANDSET} />;
