export type PluralType = 'cardinal' | 'ordinal';
export type Category = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
export type Message = string | Catalog | readonly Message[];
export interface Catalog { readonly [key: string]: Message }
export interface Options { from: string; to: string; probes?: boolean; literal?: boolean }
export interface Diagnostic {
  side: 'source' | 'target';
  severity: 'error' | 'warning';
  code: 'shape' | 'empty' | 'interpolation' | 'unknown-variable' | 'missing-variable'
    | 'unescaped-variable' | 'unused-form' | 'missing-form' | 'missing-key' | 'extra-key';
  path: string;
  message: string;
  count?: number;
}
export interface Probe {
  count: number; type: PluralType; source: string; target: string;
  sourcePresent: boolean; targetPresent: boolean;
}
export interface Report {
  from: string; to: string; families: number; errors: number; warnings: number;
  diagnostics: Diagnostic[]; probes: Probe[];
}
export declare function parseCatalog(text: string): Catalog;
export declare function samplePairs(from: string, to: string, type?: PluralType):
  { count: number; source: Category; target: Category }[];
export declare function audit(source: Catalog, target: Catalog, options: Options): Report;
