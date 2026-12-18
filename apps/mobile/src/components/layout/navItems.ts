import { Ionicons } from '@expo/vector-icons';

export type IoniconName = keyof typeof Ionicons.glyphMap;

export interface NavItem {
  href: string;
  labelKey: string;
  shortLabelKey?: string;
  icon: IoniconName;
  iconActive: IoniconName;
  testID: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    labelKey: 'nav.home',
    icon: 'home-outline',
    iconActive: 'home',
    testID: 'nav-home',
  },
  {
    href: '/live',
    labelKey: 'nav.live',
    icon: 'tv-outline',
    iconActive: 'tv',
    testID: 'nav-live',
  },
  {
    href: '/guide',
    labelKey: 'nav.guide',
    shortLabelKey: 'nav.guideShort',
    icon: 'calendar-outline',
    iconActive: 'calendar',
    testID: 'nav-guide',
  },
  {
    href: '/vod',
    labelKey: 'nav.vod',
    shortLabelKey: 'nav.vodShort',
    icon: 'film-outline',
    iconActive: 'film',
    testID: 'nav-vod',
  },
  {
    href: '/my-list',
    labelKey: 'nav.myList',
    icon: 'bookmark-outline',
    iconActive: 'bookmark',
    testID: 'nav-my-list',
  },
];

export function isNavActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/' || pathname === '';
  return pathname === href || pathname.startsWith(`${href}/`);
}
