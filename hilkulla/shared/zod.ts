/**
 * Zod without its just-in-time compiler. The compiler probes for `eval`, which the
 * content security policy rightly forbids in the browser.
 */
import { z } from "zod";

z.config({ jitless: true });

export { z };
