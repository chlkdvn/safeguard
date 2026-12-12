// Single-extension .js modules (excludes *.test.js and other dotted names).
export const modules = import.meta.glob("./**/!(*.*.*)*.*s");
