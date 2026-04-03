import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

const config: Config = {
  title: 'Specter Protocol',
  tagline: 'A Privacy Protocol for Data',
  favicon: 'img/favicon.ico',

  future: {
    v4: true,
  },

  url: 'https://whitepaper.specterchain.com',
  baseUrl: '/',
  organizationName: 'Specter-Foundation',
  projectName: 'whitepaper-website',
  onBrokenLinks: 'throw',

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  markdown: {
    mermaid: true,
  },

  themes: ['@docusaurus/theme-mermaid'],

  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.googleapis.com',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossorigin: 'anonymous',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap',
      },
    },
  ],

  stylesheets: [
    {
      href: 'https://cdn.jsdelivr.net/npm/katex@0.13.24/dist/katex.min.css',
      type: 'text/css',
      integrity: 'sha384-odtC+0UGzzFL/6PNoE8rX/SPcQDXBJ+uRepguP4QkPCm2LBxH3FA3y+fKSiJ+AmM',
      crossorigin: 'anonymous',
    },
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          routeBasePath: '/',
          remarkPlugins: [remarkMath],
          rehypePlugins: [rehypeKatex],
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    image: 'img/specter-social-card.png',
    colorMode: {
      defaultMode: 'dark',
      disableSwitch: true,
      respectPrefersColorScheme: false,
    },
    navbar: {
      title: 'Specter Protocol',
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'whitepaper',
          position: 'left',
          label: 'Whitepaper',
        },
        {
          href: 'https://specterchain.com',
          label: 'Main Site',
          position: 'right',
        },
        {
          href: 'https://github.com/Specter-Foundation',
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Protocol',
          items: [
            { label: 'Whitepaper', to: '/' },
            { label: 'Ghost Protocol', to: '/protocol/overview' },
            { label: 'Phantom Identity', to: '/phantom-identity/overview' },
          ],
        },
        {
          title: 'Developers',
          items: [
            { label: 'Architecture', to: '/architecture/overview' },
            { label: 'Zero-Knowledge Proofs', to: '/zk-proofs/overview' },
            { label: 'GitHub', href: 'https://github.com/Specter-Foundation' },
          ],
        },
        {
          title: 'Community',
          items: [
            { label: 'Discord', href: 'https://discord.gg/specter' },
            { label: 'X / Twitter', href: 'https://x.com/specterchain' },
          ],
        },
      ],
      copyright: `Copyright ${new Date().getFullYear()} Specter Foundation.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ['solidity', 'bash', 'json'],
    },
    mermaid: {
      theme: {
        dark: 'dark',
      },
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
