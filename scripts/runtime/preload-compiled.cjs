/* Explicit production entry point for the compiled operational package. */
process.env.__SHOPHUB_COMPILED_PRELOAD = "1";
require("./preload.cjs");
