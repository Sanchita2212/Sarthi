import { ICON_PATHS } from './iconPaths.js';
// Inner markup comes from the static iconPaths.js (trusted, build-time), never from user input.
export const Icon = ({ name }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] || '' }} />;
