import {themes as prismThemes} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import type {SidebarItem, SidebarItemsGenerator} from '@docusaurus/plugin-content-docs';

// 此文件运行在 Node.js 中 —— 请勿使用浏览器端代码（BOM/DOM/JSX）

// ▼▼▼ 部署配置 ▼▼▼
// 组织/用户名（GitHub organization 或 username）
const ORGANIZATION_NAME = 'easydetek';
// 仓库：若用 <org>.github.io 形式则 baseUrl 必须为 '/'；
// 若仓库名为其他（如 docs），则改成对应仓库名并把 baseUrl 改为 '/<repo>/'
const PROJECT_NAME = 'easydetek.github.io';
// 站点最终访问地址。优先读环境变量 SITE_URL，便于 Docker / CI 动态指定；
// 不设置时回退到 GitHub Pages 默认地址。
const SITE_URL = process.env.SITE_URL || `https://${ORGANIZATION_NAME}.github.io`;
// 仓库地址（用于「编辑此页」、导航 GitHub 链接）
const REPO_URL = `https://github.com/${ORGANIZATION_NAME}/${PROJECT_NAME}`;
// 开发者社区；带 UTM 以便在社区侧区分来源
const COMMUNITY_URL = 'https://community.easydetek.com/';
const communityLink = (medium: string) =>
  `${COMMUNITY_URL}?utm_source=docs&utm_medium=${medium}&utm_campaign=developer-community`;
// ▲▲▲ 部署配置 ▲▲▲

// 从自动生成的侧栏里隐藏指定文档：页面仍可访问，只是不占侧栏条目
// （用于只在「开发工具」索引里列出的工具页）
const hideFromSidebar =
  (hidden: string[]): SidebarItemsGenerator =>
  async ({defaultSidebarItemsGenerator, ...args}) => {
    const strip = (items: SidebarItem[]): SidebarItem[] =>
      items
        .filter((item) => !(item.type === 'doc' && hidden.some((name) => item.id === name || item.id.endsWith(`/${name}`))))
        .map((item) => (item.type === 'category' ? {...item, items: strip(item.items)} : item));
    return strip(await defaultSidebarItemsGenerator(args));
  };

const config: Config = {
  title: 'EasyDetek',
  tagline: '专业微波 / 毫米波雷达传感方案',
  favicon: 'img/favicon.png',

  future: {
    v4: true,
  },

  url: SITE_URL,
  baseUrl: PROJECT_NAME.endsWith('.github.io') ? '/' : `/${PROJECT_NAME}/`,

  organizationName: ORGANIZATION_NAME,
  projectName: PROJECT_NAME,

  onBrokenLinks: 'throw',
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'warn',
    },
  },

  // 国际化：默认中文，提供英文
  i18n: {
    defaultLocale: 'zh-Hans',
    locales: ['zh-Hans', 'en'],
    localeConfigs: {
      'zh-Hans': {
        label: '简体中文',
        htmlLang: 'zh-Hans',
      },
      en: {
        label: 'English',
        htmlLang: 'en',
      },
    },
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          editUrl: `${REPO_URL}/tree/main/docs/`,
          showLastUpdateTime: process.env.DISABLE_LAST_UPDATE !== '1',
        },
        blog: {
          showReadingTime: true,
          editUrl: `${REPO_URL}/tree/main/blog/`,
          blogTitle: '应用案例',
          blogSidebarTitle: '最新案例',
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
          },
          onInlineTags: 'warn',
          onInlineAuthors: 'warn',
          onUntruncatedBlogPosts: 'warn',
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  // 多 docs 实例：各产品线独立版本化、独立维护。
  // 新增产品线流程：① 建目录 xxx_docs/ ② 建 sidebars.xxx.ts ③ 在此加实例 ④ navbar 加入口
  plugins: [
    // 模组产品线
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'modules',
        path: 'modules_docs',
        routeBasePath: 'modules',
        sidebarPath: './sidebars.modules.ts',
        editUrl: `${REPO_URL}/tree/main/modules_docs/`,
        showLastUpdateTime: process.env.DISABLE_LAST_UPDATE !== '1',

      },
    ],
    // 独立传感器产品线
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'sensors',
        path: 'sensors_docs',
        routeBasePath: 'sensors',
        sidebarPath: './sidebars.sensors.ts',
        editUrl: `${REPO_URL}/tree/main/sensors_docs/`,
        showLastUpdateTime: process.env.DISABLE_LAST_UPDATE !== '1',

      },
    ],
    // 配件产品线
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'accessories',
        path: 'accessories_docs',
        routeBasePath: 'accessories',
        sidebarPath: './sidebars.accessories.ts',
        editUrl: `${REPO_URL}/tree/main/accessories_docs/`,
        showLastUpdateTime: process.env.DISABLE_LAST_UPDATE !== '1',

      },
    ],
    // 开源生态产品线
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'opensource',
        path: 'opensource_docs',
        routeBasePath: 'opensource',
        sidebarPath: './sidebars.opensource.ts',
        sidebarItemsGenerator: hideFromSidebar(['module-ota']),
        editUrl: `${REPO_URL}/tree/main/opensource_docs/`,
        showLastUpdateTime: process.env.DISABLE_LAST_UPDATE !== '1',

      },
    ],
    // 行业方案产品线（按场景组织，跨型号组合）
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'solutions',
        path: 'solutions_docs',
        routeBasePath: 'solutions',
        sidebarPath: './sidebars.solutions.ts',
        editUrl: `${REPO_URL}/tree/main/solutions_docs/`,
        showLastUpdateTime: process.env.DISABLE_LAST_UPDATE !== '1',

      },
    ],
    // 新品产品线
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'newproducts',
        path: 'newproducts_docs',
        routeBasePath: 'newproducts',
        sidebarPath: './sidebars.newproducts.ts',
        editUrl: `${REPO_URL}/tree/main/newproducts_docs/`,
        showLastUpdateTime: process.env.DISABLE_LAST_UPDATE !== '1',

      },
    ],
  ],

  // 本地离线搜索（无需 Algolia，构建时生成索引，完全离线可用）
  themes: ['@easyops-cn/docusaurus-search-local'],

  themeConfig: {
    image: 'img/logo-full.png',
    // 本地搜索配置（中英文双语分词）
    search: {
      hashed: true,
      language: ['zh', 'en'],
      indexDocs: true,
      indexBlog: true,
      indexPages: true,
    },
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      logo: {
        alt: 'EasyDetek Logo',
        src: 'img/logo-navbar.png',
        width: 160,
        height: 33,
      },
      items: [
        // 各产品线入口（每个独立 docs 实例）—— 左侧仅保留产品线
        {
          type: 'docSidebar',
          sidebarId: 'modulesSidebar',
          docsPluginId: 'modules',
          position: 'left',
          label: '模组',
        },
        {
          type: 'docSidebar',
          sidebarId: 'sensorsSidebar',
          docsPluginId: 'sensors',
          position: 'left',
          label: '传感器',
        },
        {
          type: 'docSidebar',
          sidebarId: 'accessoriesSidebar',
          docsPluginId: 'accessories',
          position: 'left',
          label: '配件',
        },
        {
          type: 'docSidebar',
          sidebarId: 'solutionsSidebar',
          docsPluginId: 'solutions',
          position: 'left',
          label: '行业方案',
        },
        {
          type: 'docSidebar',
          sidebarId: 'opensourceSidebar',
          docsPluginId: 'opensource',
          position: 'left',
          label: '开发者',
        },
        {
          type: 'docSidebar',
          sidebarId: 'newproductsSidebar',
          docsPluginId: 'newproducts',
          position: 'left',
          label: '新品',
        },
        // 各产品线独立版本下拉（右侧）—— 上下文感知，只显示当前产品线
        {
          type: 'custom-contextAwareDocsVersionDropdown',
          docsPluginId: 'modules',
          position: 'right',
          dropdownActiveClassDisabled: true,
        },
        {
          type: 'custom-contextAwareDocsVersionDropdown',
          docsPluginId: 'sensors',
          position: 'right',
          dropdownActiveClassDisabled: true,
        },
        {
          type: 'custom-contextAwareDocsVersionDropdown',
          docsPluginId: 'accessories',
          position: 'right',
          dropdownActiveClassDisabled: true,
        },
        {
          type: 'custom-contextAwareDocsVersionDropdown',
          docsPluginId: 'opensource',
          position: 'right',
          dropdownActiveClassDisabled: true,
        },
        // 案例已并入开发者栏目侧边栏；开源项目入口与开发者栏目重复，已移除
        {
          type: 'localeDropdown',
          position: 'right',
        },
        {
          type: 'custom-communityDropdown',
          label: '社区',
          position: 'right',
          items: [
            {label: '社区论坛', href: communityLink('navbar')},
            {label: '易探的 Bilibili', href: 'https://space.bilibili.com/3546607719025199'},
          ],
        },
        {
          href: REPO_URL,
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      logo: {
        alt: 'EasyDetek Logo',
        src: 'img/logo-white.png',
        width: 280,
        height: 58,
      },
      links: [
        {
          title: '产品线',
          items: [
            {label: '模组', to: '/modules/intro'},
            {label: '传感器', to: '/sensors/intro'},
            {label: '配件', to: '/accessories/intro'},
            {label: '新品', to: '/newproducts/intro'},
            {label: '开源生态', to: '/opensource/intro'},
          ],
        },
        {
          title: '通用',
          items: [
            {label: '快速开始', to: '/docs/intro'},
            {label: '应用案例', to: '/blog'},
            {
              label: 'GitHub',
              href: REPO_URL,
            },
            {
              label: '开发者社区',
              href: communityLink('footer'),
            },
          ],
        },
        {
          title: '联系我们',
          items: [
            {label: '商务合作：sales@easydetek.com', href: 'mailto:sales@easydetek.com'},
            {label: '电话：0755-27788421', href: 'tel:075527788421'},
            {label: '手机：+8615361626679', href: 'tel:+8615361626679'},
            {label: '技术支持', href: 'mailto:support@easydetek.com'},
            {label: '📝 管理后台', href: 'https://docs.easydetek.com/admin/'},
          ],
        },
      ],
      copyright: `© ${new Date().getFullYear()} EasyDetek. All rights reserved.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ['c', 'cpp', 'python', 'json'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
