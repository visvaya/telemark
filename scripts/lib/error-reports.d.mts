// Types of error-reports.mjs for the Vite configuration and the browser tests, which are TypeScript.

export declare const ERROR_REPORTS_META: string;

export declare function isReportSenderFile(path: string): boolean;

export declare function errorReportsTag(
  dsn: string,
  headersText: string,
): { tag: "meta"; attrs: { name: string; content: string }; injectTo: "head" };
