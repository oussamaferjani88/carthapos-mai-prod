/**
 * A family's name on the category bar. The first one, « Tout », is the bar's own: it is
 * always 'Tout' in the data (a stored value) and shown in the language of the screen.
 */
export const categoryLabel = (category: string, t: (key: string) => string): string => (category === 'Tout' ? t('mock.all') : category);
