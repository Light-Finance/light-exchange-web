import { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { NavLink } from 'react-router-dom';
import { observer } from 'mobx-react-lite';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faRobot,
  faGraduationCap, faShareNodes,
  faChartLine,
  faWallet,
  faBell,
  faUser,
  faRightLeft,
} from '@fortawesome/free-solid-svg-icons';
import lightexchange from 'light-exchange';
import { APP } from '../consts/app';
import { appRootStore } from '../stores/root.store';
import { translate } from '../helpers/localization';
import { ROUTE_PATHS } from '../navigations/app.navigation';
import { ROUTES } from '../consts/routes';
import './Shell.css';
import { AppVersion } from './AppVersion';

const TAB = ROUTES.mainNavigation.tabNavigation;

/**
 * The five bottom tabs, in the same order as mobile's tab.navigation.tsx.
 * `end` marks routes whose nested children should not keep the tab active.
 */
const TABS = [
  // Le marche d'abord : c'est la que l'utilisateur agit, le robot vient apres.
  { path: ROUTE_PATHS[TAB.marketNavigation.navigator], icon: faChartLine, key: 'market' },
  // P2P USDT / XAF (7/12/2026).
  { path: '/p2p', icon: faRightLeft, key: 'p2p' },
  { path: ROUTE_PATHS[TAB.aiTradingNavigation.navigator], icon: faRobot, key: 'aiTrading' },
  { path: ROUTE_PATHS[TAB.learnNavigation.navigator], icon: faShareNodes, key: 'learn' },
  { path: ROUTE_PATHS[TAB.walletNavigation.navigator], icon: faWallet, key: 'wallet' },
  { path: ROUTE_PATHS[ROUTES.mainNavigation.profilNavigation.profil], icon: faUser, key: 'profile' },
];

const tabLabel = (key: string) => {
  const label = translate(`tabs.${key}`);
  // i18n-js renders a "[missing …]" placeholder for absent keys; fall back to
  // the mobile navigator names rather than showing that to the user.
  if (label.startsWith('[missing')) {
    const fallbacks: Record<string, string> = {
      aiTrading: TAB.aiTradingNavigation.navigator,
      market: TAB.marketNavigation.navigator,
      p2p: 'P2P',
      learn: TAB.learnNavigation.navigator,
      wallet: TAB.walletNavigation.navigator,
      profile: ROUTES.mainNavigation.profilNavigation.profil,
    };
    return fallbacks[key] ?? key;
  }
  return label;
};

/**
 * Responsive app chrome. Below 768px this is mobile's bottom tab bar; above it
 * the same destinations become a left sidebar, so desktop gets a real layout
 * instead of a stretched phone screen.
 */
export const Shell = observer(({ children }: { children: ReactNode }) => {
  const user = appRootStore.authStore.user;
  const unread = appRootStore.notifStore.unreadCount;
  const location = useLocation();

  // Keep the badge current on every navigation; the store throttles this to one
  // request per minute, so this is cheap even though it fires on each route change.
  useEffect(() => {
    appRootStore.notifStore.refreshBadge();
  }, [location.pathname]);

  return (
    <div className="shell">
      <aside className="shell__sidebar">
        <div className="shell__brand">
          {lightexchange.app.INFO.APP_NAME}
          <span className="shell__version"><AppVersion /></span>
        </div>
        <nav className="shell__nav" aria-label="Main">
          {TABS.map(tab => (
            <NavLink
              key={tab.key}
              to={tab.path}
              className={({ isActive }) => `shell__navlink ${isActive ? 'is-active' : ''}`}
            >
              <FontAwesomeIcon icon={tab.icon} fixedWidth />
              <span>{tabLabel(tab.key)}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="shell__main">
        <header className="shell__topbar">
          <div className="shell__brand shell__brand--mobile">
            {lightexchange.app.INFO.APP_NAME}
            <span className="shell__version"><AppVersion /></span>
          </div>
          <div className="shell__topbar-actions">
            <NavLink
              to={ROUTE_PATHS[ROUTES.mainNavigation.profilNavigation.notification]}
              className="shell__iconlink"
              aria-label={ROUTES.mainNavigation.profilNavigation.notification}
            >
              <FontAwesomeIcon icon={faBell} />
              {unread > 0 ? (
                <span className="shell__badge">{unread > 99 ? '99+' : unread}</span>
              ) : null}
            </NavLink>
            <NavLink
              to={ROUTE_PATHS[ROUTES.mainNavigation.profilNavigation.profil]}
              className="shell__iconlink"
              aria-label={ROUTES.mainNavigation.profilNavigation.profil}
            >
              <FontAwesomeIcon icon={faUser} />
              <span className="shell__username">{user?.name || user?.email}</span>
            </NavLink>
          </div>
        </header>

        <main className="shell__content">{children}</main>
      </div>

      <nav className="shell__tabbar" aria-label="Main">
        {TABS.map(tab => (
          <NavLink
            key={tab.key}
            to={tab.path}
            className={({ isActive }) => `shell__tab ${isActive ? 'is-active' : ''}`}
          >
            <FontAwesomeIcon icon={tab.icon} />
            <span>{tabLabel(tab.key)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
});
