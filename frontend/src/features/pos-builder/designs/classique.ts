import { DEFAULT_TOKENS } from '../contract/designTokens';
import { DEFAULT_SHELL } from '../contract/shell';
import { posPages } from '../templates/posPages';
import type { Design } from './designTypes';

/**
 * "Classique": exactly today's design. The icon rail, every widget drawn the
 * classic way (no variant is set, so instances render as they always did), the
 * five reference pages and the default look. Applying it is how a client gets
 * back to the reference POS after trying another design.
 */
export const CLASSIQUE: Design = {
  id: 'classique',
  nameKey: 'designs.classique.name',
  descriptionKey: 'designs.classique.description',
  tokens: {
    color: DEFAULT_TOKENS.color,
    shape: DEFAULT_TOKENS.shape,
    motion: DEFAULT_TOKENS.motion,
    shell: DEFAULT_TOKENS.shell,
    typography: DEFAULT_TOKENS.typography,
    controls: DEFAULT_TOKENS.controls,
  },
  shell: DEFAULT_SHELL,
  widgetVariants: {},
  pages: posPages,
};
