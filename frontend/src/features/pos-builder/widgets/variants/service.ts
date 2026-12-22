/**
 * Shared vocabulary of the Service (restaurant) variants: how a category maps to
 * a course on the order, and the fixed colours of the service action buttons.
 *
 * The action colours are FIXED, like the category palette: the dark preview
 * swaps the brand accent for amber, which white text cannot sit on, and a server
 * learns "orange = kitchen, green = pay". Every one carries white text at AA.
 */

export const COURSES = ['starters', 'mains', 'desserts', 'drinks'] as const;
export type Course = (typeof COURSES)[number];

/** i18n key of each course heading. */
export const COURSE_KEYS: Readonly<Record<Course, string>> = {
  starters: 'widgets.variants.courseStarters',
  mains: 'widgets.variants.courseMains',
  desserts: 'widgets.variants.courseDesserts',
  drinks: 'widgets.variants.courseDrinks',
};

const COURSE_OF_CATEGORY: Readonly<Record<string, Course>> = {
  Salades: 'starters',
  Sandwichs: 'mains',
  Plats: 'mains',
  Pâtisseries: 'desserts',
  Desserts: 'desserts',
  Boissons: 'drinks',
};

/** The course a dish is served in; an unknown category is a main. */
export function courseOf(category: string | undefined): Course {
  return (category && COURSE_OF_CATEGORY[category]) || 'mains';
}

export const SERVICE_COLORS = {
  kitchen: '#C2410C',
  pay: '#15803D',
  table: '#1D4ED8',
  note: '#6D28D9',
  discount: '#A16207',
  split: '#0E7490',
  offer: '#BE185D',
  cancel: '#B91C1C',
} as const;

/** The wall-clock "HH:MM" a sale is stamped with. */
export function clockTime(now = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
