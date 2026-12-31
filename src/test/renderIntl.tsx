import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { catalogs } from '../i18n';

/** Server-renders a node under one of the shipped catalogs. */
export const renderIntl = (node: ReactNode, locale: keyof typeof catalogs = 'en'): string =>
  renderToStaticMarkup(
    <IntlProvider locale={locale} messages={catalogs[locale]} defaultLocale="en">
      {node}
    </IntlProvider>,
  );
