/**
 * A `node:module` resolver hook that treats `.css` as an empty module.
 *
 * The game imports its stylesheets from JavaScript (`import './lab.css'`), which
 * Vite handles and Node does not. Without this the boot probe cannot import the
 * REAL entry point and would have to test a copy of it — and a copy proves
 * nothing about the file that ships.
 */
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('.css')) {
    return { url: `data:text/javascript,export default {}`, shortCircuit: true };
  }
  return next(specifier, context);
}
