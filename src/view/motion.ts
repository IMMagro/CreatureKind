// Chi chiede meno movimento al sistema vede acqua ferma e nessuna scia.
const query = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
export const calm = () => !!query?.matches
