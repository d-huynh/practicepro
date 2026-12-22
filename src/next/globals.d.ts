// What other files put on the page: i18n.js, format.js, cloud.js, version.js and vendor/.
type Vars = Record<string, unknown>;
declare function tx(text: string, vars?: Vars): string;
declare function txn(text: string, n: number, vars?: Vars): string;
