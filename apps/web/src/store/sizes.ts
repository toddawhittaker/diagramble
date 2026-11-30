// The fixed size of each symbol kind, in canvas units. A process is the size
// createProject gives process 0 (docs/SPEC.md section 4.1); the others follow the prototype.
export const SYMBOL_SIZE = {
  process: { width: 160, height: 120 },
  externalEntity: { width: 120, height: 90 },
  dataStore: { width: 200, height: 56 },
} as const;
