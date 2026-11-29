// Preloaded before every test file (bunfig.toml). `import "server-only"` throws outside a bundler;
// here it is the empty marker it is in the app. (Not --conditions=react-server: that also swaps
// react-dom/server for a stub, and the emails in src/lib/emails render with it.)
import { mock } from "bun:test";

mock.module("server-only", () => ({}));
