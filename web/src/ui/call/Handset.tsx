/** A telephone handset: lifted to answer, lying down to hang up. */
export function Handset({ down = false }: { down?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden focusable="false">
      <path
        transform={down ? "translate(0 1)" : "rotate(-135 16 16)"}
        fill="currentColor"
        d="M4.500 17.200C4.500 11.800 9.700 9.200 16 9.200s11.500 2.600 11.500 8v2.300c0 1.100-.9 2-2 2h-3.900c-1.100 0-2-.9-2-2v-2.600c-2.300-.7-4.900-.7-7.200 0v2.600c0 1.100-.9 2-2 2H6.500c-1.100 0-2-.9-2-2z"
      />
    </svg>
  );
}
