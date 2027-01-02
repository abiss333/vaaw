/**
 * Встроенные статьи изменений для окна «Что нового».
 * Показывается один раз при первом запуске после обновления (localStorage driftune-last-seen-version).
 * Обновлять при каждом релизе: добавить запись в CHANGELOG_SPEC и тексты в locales/{ru,en}/common.json (changelog.*).
 * Полный текст релиза по-прежнему публикуется в .github/release-notes/v<version>.md.
 */
import { t, type TranslationKey } from '../../i18n';
import { compareVersions, normalizeVersion } from '../../shared/update';

export interface ChangelogSection {
  title: string;
  items: string[];
}

export interface ChangelogEntry {
  version: string;
  /** Короткий заголовок-«соль» патча под названием окна. */
  headline: string;
  sections: ChangelogSection[];
}

interface ChangelogSectionSpec {
  titleKey: TranslationKey;
  itemKeys: TranslationKey[];
}

interface ChangelogEntrySpec {
  version: string;
  headlineKey: TranslationKey;
  sections: ChangelogSectionSpec[];
}

const CHANGELOG_SPEC: ChangelogEntrySpec[] = [
  {
    version: '0.29.0',
    headlineKey: 'common.changelog.0_29_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_29_0.s0.title',
        itemKeys: [
          'common.changelog.0_29_0.s0.i0',
          'common.changelog.0_29_0.s0.i1',
          'common.changelog.0_29_0.s0.i2',
          'common.changelog.0_29_0.s0.i3',
          'common.changelog.0_29_0.s0.i4',
        ],
      },
    ],
  },
  {
    version: '0.28.19',
    headlineKey: 'common.changelog.0_28_19.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_19.s0.title',
        itemKeys: [
          'common.changelog.0_28_19.s0.i0',
          'common.changelog.0_28_19.s0.i1',
          'common.changelog.0_28_19.s0.i2',
          'common.changelog.0_28_19.s0.i3',
          'common.changelog.0_28_19.s0.i4',
          'common.changelog.0_28_19.s0.i5',
        ],
      },
    ],
  },
  {
    version: '0.28.18',
    headlineKey: 'common.changelog.0_28_18.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_18.s0.title',
        itemKeys: [
          'common.changelog.0_28_18.s0.i0',
          'common.changelog.0_28_18.s0.i1',
          'common.changelog.0_28_18.s0.i2',
          'common.changelog.0_28_18.s0.i3',
          'common.changelog.0_28_18.s0.i4',
        ],
      },
    ],
  },
  {
    version: '0.28.17',
    headlineKey: 'common.changelog.0_28_17.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_17.s0.title',
        itemKeys: [
          'common.changelog.0_28_17.s0.i0',
          'common.changelog.0_28_17.s0.i1',
          'common.changelog.0_28_17.s0.i2',
          'common.changelog.0_28_17.s0.i3',
          'common.changelog.0_28_17.s0.i4',
          'common.changelog.0_28_17.s0.i5',
        ],
      },
    ],
  },
  {
    version: '0.28.16',
    headlineKey: 'common.changelog.0_28_16.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_16.s0.title',
        itemKeys: [
          'common.changelog.0_28_16.s0.i0',
          'common.changelog.0_28_16.s0.i1',
          'common.changelog.0_28_16.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.28.15',
    headlineKey: 'common.changelog.0_28_15.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_15.s0.title',
        itemKeys: [
          'common.changelog.0_28_15.s0.i0',
          'common.changelog.0_28_15.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.14',
    headlineKey: 'common.changelog.0_28_14.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_14.s0.title',
        itemKeys: [
          'common.changelog.0_28_14.s0.i0',
          'common.changelog.0_28_14.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.13',
    headlineKey: 'common.changelog.0_28_13.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_13.s0.title',
        itemKeys: [
          'common.changelog.0_28_13.s0.i0',
          'common.changelog.0_28_13.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.12',
    headlineKey: 'common.changelog.0_28_12.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_12.s0.title',
        itemKeys: [
          'common.changelog.0_28_12.s0.i0',
          'common.changelog.0_28_12.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.11',
    headlineKey: 'common.changelog.0_28_11.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_11.s0.title',
        itemKeys: [
          'common.changelog.0_28_11.s0.i0',
          'common.changelog.0_28_11.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.10',
    headlineKey: 'common.changelog.0_28_10.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_10.s0.title',
        itemKeys: [
          'common.changelog.0_28_10.s0.i0',
          'common.changelog.0_28_10.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.9',
    headlineKey: 'common.changelog.0_28_9.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_9.s0.title',
        itemKeys: [
          'common.changelog.0_28_9.s0.i0',
          'common.changelog.0_28_9.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.8',
    headlineKey: 'common.changelog.0_28_8.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_8.s0.title',
        itemKeys: [
          'common.changelog.0_28_8.s0.i0',
          'common.changelog.0_28_8.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.7',
    headlineKey: 'common.changelog.0_28_7.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_7.s0.title',
        itemKeys: [
          'common.changelog.0_28_7.s0.i0',
          'common.changelog.0_28_7.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.6',
    headlineKey: 'common.changelog.0_28_6.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_6.s0.title',
        itemKeys: [
          'common.changelog.0_28_6.s0.i0',
          'common.changelog.0_28_6.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.5',
    headlineKey: 'common.changelog.0_28_5.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_5.s0.title',
        itemKeys: [
          'common.changelog.0_28_5.s0.i0',
          'common.changelog.0_28_5.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.4',
    headlineKey: 'common.changelog.0_28_4.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_4.s0.title',
        itemKeys: [
          'common.changelog.0_28_4.s0.i0',
          'common.changelog.0_28_4.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.3',
    headlineKey: 'common.changelog.0_28_3.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_3.s0.title',
        itemKeys: [
          'common.changelog.0_28_3.s0.i0',
          'common.changelog.0_28_3.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.2',
    headlineKey: 'common.changelog.0_28_2.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_2.s0.title',
        itemKeys: [
          'common.changelog.0_28_2.s0.i0',
          'common.changelog.0_28_2.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.1',
    headlineKey: 'common.changelog.0_28_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_1.s0.title',
        itemKeys: [
          'common.changelog.0_28_1.s0.i0',
          'common.changelog.0_28_1.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.28.0',
    headlineKey: 'common.changelog.0_28_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_28_0.s0.title',
        itemKeys: [
          'common.changelog.0_28_0.s0.i0',
          'common.changelog.0_28_0.s0.i1',
          'common.changelog.0_28_0.s0.i2',
          'common.changelog.0_28_0.s0.i3',
        ],
      },
    ],
  },
  {
    version: '0.27.6',
    headlineKey: 'common.changelog.0_27_6.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_27_6.s0.title',
        itemKeys: [
          'common.changelog.0_27_6.s0.i0',
          'common.changelog.0_27_6.s0.i1',
        ],
      },
    ],
  },
  {
    version: '0.27.5',
    headlineKey: 'common.changelog.0_27_5.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_27_5.s0.title',
        itemKeys: [
          'common.changelog.0_27_5.s0.i0',
          'common.changelog.0_27_5.s0.i1',
          'common.changelog.0_27_5.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.27.4',
    headlineKey: 'common.changelog.0_27_4.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_27_4.s0.title',
        itemKeys: [
          'common.changelog.0_27_4.s0.i0',
          'common.changelog.0_27_4.s0.i1',
          'common.changelog.0_27_4.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.27.3',
    headlineKey: 'common.changelog.0_27_3.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_27_3.s0.title',
        itemKeys: [
          'common.changelog.0_27_3.s0.i0',
          'common.changelog.0_27_3.s0.i1',
          'common.changelog.0_27_3.s0.i2',
          'common.changelog.0_27_3.s0.i3',
          'common.changelog.0_27_3.s0.i4',
          'common.changelog.0_27_3.s0.i5',
        ],
      },
    ],
  },
  {
    version: '0.27.2',
    headlineKey: 'common.changelog.0_27_2.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_27_2.s0.title',
        itemKeys: [
          'common.changelog.0_27_2.s0.i0',
          'common.changelog.0_27_2.s0.i1',
          'common.changelog.0_27_2.s0.i2',
          'common.changelog.0_27_2.s0.i3',
          'common.changelog.0_27_2.s0.i4',
        ],
      },
    ],
  },
  {
    version: '0.27.1',
    headlineKey: 'common.changelog.0_27_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_27_1.s0.title',
        itemKeys: [
          'common.changelog.0_27_1.s0.i0',
          'common.changelog.0_27_1.s0.i1',
          'common.changelog.0_27_1.s0.i2',
          'common.changelog.0_27_1.s0.i3',
          'common.changelog.0_27_1.s0.i4',
        ],
      },
    ],
  },
  {
    version: '0.27.0',
    headlineKey: 'common.changelog.0_27_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_27_0.s0.title',
        itemKeys: [
          'common.changelog.0_27_0.s0.i0',
          'common.changelog.0_27_0.s0.i1',
          'common.changelog.0_27_0.s0.i2',
          'common.changelog.0_27_0.s0.i3',
          'common.changelog.0_27_0.s0.i4',
        ],
      },
    ],
  },
  {
    version: '0.26.10',
    headlineKey: 'common.changelog.0_26_10.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_10.s0.title',
        itemKeys: [
          'common.changelog.0_26_10.s0.i0',
          'common.changelog.0_26_10.s0.i1',
          'common.changelog.0_26_10.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.26.9',
    headlineKey: 'common.changelog.0_26_9.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_9.s0.title',
        itemKeys: [
          'common.changelog.0_26_9.s0.i0',
          'common.changelog.0_26_9.s0.i1',
          'common.changelog.0_26_9.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.26.8',
    headlineKey: 'common.changelog.0_26_8.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_8.s0.title',
        itemKeys: [
          'common.changelog.0_26_8.s0.i0',
          'common.changelog.0_26_8.s0.i1',
          'common.changelog.0_26_8.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.26.7',
    headlineKey: 'common.changelog.0_26_7.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_7.s0.title',
        itemKeys: [
          'common.changelog.0_26_7.s0.i0',
          'common.changelog.0_26_7.s0.i1',
          'common.changelog.0_26_7.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.26.6',
    headlineKey: 'common.changelog.0_26_6.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_6.s0.title',
        itemKeys: [
          'common.changelog.0_26_6.s0.i0',
          'common.changelog.0_26_6.s0.i1',
          'common.changelog.0_26_6.s0.i2',
        ],
      },
    ],
  },
  {
    version: '0.26.5',
    headlineKey: 'common.changelog.0_26_5.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_5.s0.title',
        itemKeys: ['common.changelog.0_26_5.s0.i0', 'common.changelog.0_26_5.s0.i1'],
      },
    ],
  },
  {
    version: '0.26.4',
    headlineKey: 'common.changelog.0_26_4.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_4.s0.title',
        itemKeys: ['common.changelog.0_26_4.s0.i0', 'common.changelog.0_26_4.s0.i1'],
      },
    ],
  },
  {
    version: '0.26.3',
    headlineKey: 'common.changelog.0_26_3.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_3.s0.title',
        itemKeys: ['common.changelog.0_26_3.s0.i0'],
      },
    ],
  },
  {
    version: '0.26.2',
    headlineKey: 'common.changelog.0_26_2.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_2.s0.title',
        itemKeys: ['common.changelog.0_26_2.s0.i0'],
      },
    ],
  },
  {
    version: '0.26.1',
    headlineKey: 'common.changelog.0_26_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_1.s0.title',
        itemKeys: ['common.changelog.0_26_1.s0.i0'],
      },
    ],
  },
  {
    version: '0.26.0',
    headlineKey: 'common.changelog.0_26_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_26_0.s0.title',
        itemKeys: [
          'common.changelog.0_26_0.s0.i0',
          'common.changelog.0_26_0.s0.i1',
          'common.changelog.0_26_0.s0.i2',
          'common.changelog.0_26_0.s0.i3',
          'common.changelog.0_26_0.s0.i4',
        ],
      },
    ],
  },
  {
    version: '0.25.1',
    headlineKey: 'common.changelog.0_25_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_25_1.s0.title',
        itemKeys: ['common.changelog.0_25_1.s0.i0', 'common.changelog.0_25_1.s0.i1', 'common.changelog.0_25_1.s0.i2'],
      },
    ],
  },
  {
    version: '0.25.0',
    headlineKey: 'common.changelog.0_25_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_25_0.s0.title',
        itemKeys: ['common.changelog.0_25_0.s0.i0', 'common.changelog.0_25_0.s0.i1', 'common.changelog.0_25_0.s0.i2'],
      },
    ],
  },
  {
    version: '0.24.2',
    headlineKey: 'common.changelog.0_24_2.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_24_2.s0.title',
        itemKeys: ['common.changelog.0_24_2.s0.i0', 'common.changelog.0_24_2.s0.i1', 'common.changelog.0_24_2.s0.i2'],
      },
    ],
  },
  {
    version: '0.24.1',
    headlineKey: 'common.changelog.0_24_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_24_1.s0.title',
        itemKeys: ['common.changelog.0_24_1.s0.i0', 'common.changelog.0_24_1.s0.i1', 'common.changelog.0_24_1.s0.i2', 'common.changelog.0_24_1.s0.i3'],
      },
    ],
  },
  {
    version: '0.24.0',
    headlineKey: 'common.changelog.0_24_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_24_0.s0.title',
        itemKeys: ['common.changelog.0_24_0.s0.i0', 'common.changelog.0_24_0.s0.i1', 'common.changelog.0_24_0.s0.i2', 'common.changelog.0_24_0.s0.i3', 'common.changelog.0_24_0.s0.i4'],
      },
    ],
  },
  {
    version: '0.23.0',
    headlineKey: 'common.changelog.0_23_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_23_0.s0.title',
        itemKeys: ['common.changelog.0_23_0.s0.i0', 'common.changelog.0_23_0.s0.i1', 'common.changelog.0_23_0.s0.i2', 'common.changelog.0_23_0.s0.i3', 'common.changelog.0_23_0.s0.i4'],
      },
    ],
  },
  {
    version: '0.22.1',
    headlineKey: 'common.changelog.0_22_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_22_1.s0.title',
        itemKeys: ['common.changelog.0_22_1.s0.i0', 'common.changelog.0_22_1.s0.i1', 'common.changelog.0_22_1.s0.i2', 'common.changelog.0_22_1.s0.i3', 'common.changelog.0_22_1.s0.i4', 'common.changelog.0_22_1.s0.i5', 'common.changelog.0_22_1.s0.i6', 'common.changelog.0_22_1.s0.i7'],
      },
    ],
  },
  {
    version: '0.22.0',
    headlineKey: 'common.changelog.0_22_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_22_0.s0.title',
        itemKeys: ['common.changelog.0_22_0.s0.i0', 'common.changelog.0_22_0.s0.i1', 'common.changelog.0_22_0.s0.i2', 'common.changelog.0_22_0.s0.i3'],
      },
    ],
  },
  {
    version: '0.21.0',
    headlineKey: 'common.changelog.0_21_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_21_0.s0.title',
        itemKeys: ['common.changelog.0_21_0.s0.i0', 'common.changelog.0_21_0.s0.i1', 'common.changelog.0_21_0.s0.i2', 'common.changelog.0_21_0.s0.i3'],
      },
    ],
  },
  {
    version: '0.20.1',
    headlineKey: 'common.changelog.0_20_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_20_1.s0.title',
        itemKeys: ['common.changelog.0_20_1.s0.i0', 'common.changelog.0_20_1.s0.i1', 'common.changelog.0_20_1.s0.i2', 'common.changelog.0_20_1.s0.i3', 'common.changelog.0_20_1.s0.i4'],
      },
    ],
  },
  {
    version: '0.20.0',
    headlineKey: 'common.changelog.0_20_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_20_0.s0.title',
        itemKeys: ['common.changelog.0_20_0.s0.i0', 'common.changelog.0_20_0.s0.i1', 'common.changelog.0_20_0.s0.i2', 'common.changelog.0_20_0.s0.i3', 'common.changelog.0_20_0.s0.i5'],
      },
    ],
  },
  {
    version: '0.19.0',
    headlineKey: 'common.changelog.0_19_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_19_0.s0.title',
        itemKeys: ['common.changelog.0_19_0.s0.i0', 'common.changelog.0_19_0.s0.i1', 'common.changelog.0_19_0.s0.i2', 'common.changelog.0_19_0.s0.i3'],
      },
    ],
  },
  {
    version: '0.18.0',
    headlineKey: 'common.changelog.0_18_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_18_0.s0.title',
        itemKeys: ['common.changelog.0_18_0.s0.i0', 'common.changelog.0_18_0.s0.i1', 'common.changelog.0_18_0.s0.i2', 'common.changelog.0_18_0.s0.i3', 'common.changelog.0_18_0.s0.i4', 'common.changelog.0_18_0.s0.i5', 'common.changelog.0_18_0.s0.i6'],
      },
    ],
  },
  {
    version: '0.17.4',
    headlineKey: 'common.changelog.0_17_4.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_17_4.s0.title',
        itemKeys: ['common.changelog.0_17_4.s0.i0', 'common.changelog.0_17_4.s0.i1', 'common.changelog.0_17_4.s0.i2'],
      },
      {
        titleKey: 'common.changelog.0_17_4.s1.title',
        itemKeys: ['common.changelog.0_17_4.s1.i0'],
      },
    ],
  },
  {
    version: '0.17.3',
    headlineKey: 'common.changelog.0_17_3.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_17_3.s0.title',
        itemKeys: ['common.changelog.0_17_3.s0.i0', 'common.changelog.0_17_3.s0.i1', 'common.changelog.0_17_3.s0.i2'],
      },
      {
        titleKey: 'common.changelog.0_17_3.s1.title',
        itemKeys: ['common.changelog.0_17_3.s1.i0'],
      },
    ],
  },
  {
    version: '0.17.2',
    headlineKey: 'common.changelog.0_17_2.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_17_2.s0.title',
        itemKeys: ['common.changelog.0_17_2.s0.i0', 'common.changelog.0_17_2.s0.i1', 'common.changelog.0_17_2.s0.i2'],
      },
      {
        titleKey: 'common.changelog.0_17_2.s1.title',
        itemKeys: ['common.changelog.0_17_2.s1.i0'],
      },
    ],
  },
  {
    version: '0.17.1',
    headlineKey: 'common.changelog.0_17_1.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_17_1.s0.title',
        itemKeys: ['common.changelog.0_17_1.s0.i0', 'common.changelog.0_17_1.s0.i1'],
      },
      {
        titleKey: 'common.changelog.0_17_1.s1.title',
        itemKeys: ['common.changelog.0_17_1.s1.i0', 'common.changelog.0_17_1.s1.i1', 'common.changelog.0_17_1.s1.i2', 'common.changelog.0_17_1.s1.i3', 'common.changelog.0_17_1.s1.i4'],
      },
    ],
  },
  {
    version: '0.17.0',
    headlineKey: 'common.changelog.0_17_0.headline',
    sections: [
      {
        titleKey: 'common.changelog.0_17_0.s0.title',
        itemKeys: ['common.changelog.0_17_0.s0.i0', 'common.changelog.0_17_0.s0.i1', 'common.changelog.0_17_0.s0.i2'],
      },
      {
        titleKey: 'common.changelog.0_17_0.s1.title',
        itemKeys: ['common.changelog.0_17_0.s1.i0', 'common.changelog.0_17_0.s1.i1', 'common.changelog.0_17_0.s1.i2', 'common.changelog.0_17_0.s1.i3', 'common.changelog.0_17_0.s1.i4'],
      },
      {
        titleKey: 'common.changelog.0_17_0.s2.title',
        itemKeys: ['common.changelog.0_17_0.s2.i0', 'common.changelog.0_17_0.s2.i1'],
      },
      {
        titleKey: 'common.changelog.0_17_0.s3.title',
        itemKeys: ['common.changelog.0_17_0.s3.i0', 'common.changelog.0_17_0.s3.i1', 'common.changelog.0_17_0.s3.i2'],
      },
    ],
  },
];

function buildEntry(spec: ChangelogEntrySpec): ChangelogEntry {
  return {
    version: spec.version,
    headline: t(spec.headlineKey),
    sections: spec.sections.map((section) => ({
      title: t(section.titleKey),
      items: section.itemKeys.map((key) => t(key)),
    })),
  };
}

export function getChangelogEntry(version: string): ChangelogEntry | null {
  const spec = CHANGELOG_SPEC.find((entry) => entry.version === version);
  return spec ? buildEntry(spec) : null;
}

/**
 * Встроенные статьи для всех версий в (fromExclusive, toInclusive], от новых к старым.
 * Версии без статьи пропускаются. Невалидные/одинаковые границы → пустой массив.
 */
export function getChangelogEntriesBetween(fromExclusive: string | null | undefined, toInclusive: string): ChangelogEntry[] {
  const from = normalizeVersion(fromExclusive ?? null);
  const to = normalizeVersion(toInclusive);
  if (!to) return [];
  return CHANGELOG_SPEC
    .filter((spec) => {
      const v = normalizeVersion(spec.version);
      if (!v) return false;
      if (compareVersions(v, to) >= 0) return false; // сама текущая версия собирается отдельно
      if (from && compareVersions(v, from) <= 0) return false; // уже виденные
      return true;
    })
    .sort((a, b) => compareVersions(b.version, a.version))
    .map((spec) => buildEntry(spec));
}
