/** Wraps demo-Tally collection rows the way Tally does. Own file so the sim-* modules never import sim-registry at runtime. Maintainer: Sirah Digital. */
export const simWrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
