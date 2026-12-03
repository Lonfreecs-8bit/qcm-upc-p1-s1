// Catalogue de la boutique : thèmes de couleurs et accessoires de Doudou. Les prix sont figés à l'achat (voir coins.js).
import { derive } from './colors.js';
const T = (id, name, price, mode, bg, acc, extra = {}) => ({ id, kind: 'theme', name, price, mode, bg, acc, ...extra });
export const THEMES = [
  T('nuit', 'Nuit bleue', 120, 'dark', '#0B1020', '#7AA2FF'),
  T('foret', 'Forêt', 120, 'dark', '#0C1512', '#6EE7A8'),
  T('braise', 'Braise', 200, 'dark', '#1A0E0C', '#FF8A5C'),
  T('lavande', 'Lavande', 200, 'light', '#F3EFFA', '#6246D1'),
  T('menthe', 'Menthe', 200, 'light', '#EDF7F2', '#12724A'),
  T('sable', 'Sable', 200, 'light', '#F7F1E6', '#8A5600'),
  T('oled', 'Noir pur', 350, 'dark', '#000000', '#E7E9ED'),
  T('aurore', 'Aurore', 500, 'dark', '#0A1418', '#5FF0D0', { fx: 'aurora' }),
  T('etoiles', 'Ciel étoilé', 600, 'dark', '#070A18', '#B9A4FF', { fx: 'stars' }),
  T('neige', 'Neige', 600, 'light', '#EEF3F8', '#1F4FD6', { fx: 'snow' }),
  T('sakura', 'Cerisier', 700, 'light', '#FBEFF3', '#BE2A72', { fx: 'petals' }),
  T('minuit', 'Minuit doré', 900, 'dark', '#0F0D08', '#F2C23B', { fx: 'stars', badge: 'exam1' }),
];
// Accessoires de Doudou : emplacement (slot) et prix. badge : trophée à avoir obtenu pour pouvoir l'acheter.
const A = (id, name, price, slot, extra = {}) => ({ id, kind: 'acc', name, price, slot, ...extra });
export const ACCESSORIES = [
  A('stetho', 'Stéthoscope', 80, 'neck'),
  A('lunettes', 'Lunettes rondes', 80, 'eyes'),
  A('bonnet', 'Bonnet de bloc', 100, 'head'),
  A('couronne', 'Couronne', 400, 'head', { badge: 'gold1' }),
  A('cafe', 'Café du matin', 60, 'hand'),
  A('fiche', 'Fiche de révision', 60, 'hand'),
  A('diplome', 'Chapeau de diplômé', 500, 'head', { badge: 'exam25' }),
  A('echarpe', 'Écharpe', 90, 'neck'),
];
// Fonctionnalités débloquées par achat.
export const FEATURES = [{ id: 'fondperso', kind: 'feat', name: 'Fond personnalisé', price: 500, desc: "Ta propre photo ou un GIF en fond d'écran, avec un voile automatique pour garder le texte lisible." }];
export const SLOTS = [['head', 'Tête'], ['eyes', 'Yeux'], ['neck', 'Cou'], ['hand', 'Main']];
export const CATALOG = Object.fromEntries([...THEMES, ...ACCESSORIES, ...FEATURES].map(x => [x.id, x]));
export const paletteOf = t => derive(t.bg, t.acc, t.mode);
