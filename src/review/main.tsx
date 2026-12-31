import React from 'react';
import { createRoot } from 'react-dom/client';
import { IntlProvider } from 'react-intl';
import { catalogs } from '../i18n';
import { ReviewPack } from './ReviewPack';
import '../index.css';
import './review.css';

// The pack is English: its readers are RYA and USCG examiners checking the
// English rule text, and the paragraphs it quotes are never translated.
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <IntlProvider locale="en" messages={catalogs.en} defaultLocale="en">
      <ReviewPack />
    </IntlProvider>
  </React.StrictMode>,
);
