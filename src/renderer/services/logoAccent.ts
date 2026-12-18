import { createContext, useContext } from 'react';
import { createDefaultUiCustomization } from '../../shared/customization';

/**
 * Акцент неона в логотипе. Отдельной настройки нет: цвет всегда равен акцентному
 * цвету интерфейса (`uiCustomization.accentColor`) — App.tsx провайдит его сюда.
 * Значение ниже используется только вне провайдера (до загрузки настроек).
 */
export const LogoAccentContext = createContext<string>(createDefaultUiCustomization().accentColor);
export const useLogoAccent = (): string => useContext(LogoAccentContext);
