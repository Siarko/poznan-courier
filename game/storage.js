// The preview on GitHub Pages shares its origin, and so its localStorage, with the published game
const prefix = location.pathname.includes('/preview/') ? 'preview-' : '';
export const storage = {
  getItem: key => localStorage.getItem(prefix + key),
  setItem: (key, value) => localStorage.setItem(prefix + key, value),
};
