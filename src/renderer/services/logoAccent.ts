import { createContext, useContext } from 'react';
import { LOGO_ACCENT_DEFAULT } from '../../shared/customization';

/**
 * Акцент неона в логотипе. Вне провайдера (или до загрузки настроек) — фирменный синий.
 * AppLogo при этом значении рисует растровый арт «01»; иначе — вектор со своими цветами.
 */
export const LogoAccentContext = createContext<string>(LOGO_ACCENT_DEFAULT);
export const useLogoAccent = (): string => useContext(LogoAccentContext);
