// Types of bundle-choice.mjs for the Vite configuration, which is TypeScript.

export declare const BUNDLE_TARGETS: { readonly MODERN: string[]; readonly COMPAT: string[] };

export declare const MODERN_BUILT_INS: readonly string[];

export declare const COMPAT_FLOOR_BUILT_INS: readonly string[];

export declare const BUNDLE_META: {
  readonly MODERN_ENTRY: string;
  readonly COMPAT_POLYFILLS: string;
  readonly COMPAT_ENTRY: string;
};

export declare function isCompatBundleFile(path: string): boolean;

export declare function pageWithBundleChoice(html: string): string;

export declare function withoutLegacyGuard(code: string): string;
