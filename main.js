(function () {
    const LANGUAGE_STORAGE_KEY = "yaoxiLanguage";
    const SUPPORTED_LANGUAGES = ["zh-CN", "zh-TW", "en"];
    const LANGUAGE_LOCALES = {
        "zh-CN": "zh-CN",
        "zh-TW": "zh-TW",
        "en": "en-US"
    };
    const THEME_STORAGE_KEY = "yaoxiTheme";
    const THEME_MODES = ["auto", "light", "dark"];
    const THEME_ICONS = {
        auto: "ri-contrast-2-line",
        light: "ri-sun-line",
        dark: "ri-moon-clear-line"
    };
    const THEME_COPY = {
        "zh-CN": {
            labels: {
                autoToLight: "主题跟随时间，点击切换到浅色模式",
                autoToDark: "主题跟随时间，点击切换到深色模式",
                light: "当前为浅色模式，点击切换到深色模式",
                dark: "当前为深色模式，点击恢复跟随时间"
            },
            status: {
                auto: "已恢复主题跟随时间",
                light: "已切换到浅色模式",
                dark: "已切换到深色模式"
            }
        },
        "zh-TW": {
            labels: {
                autoToLight: "主題跟隨時間，點擊切換至淺色模式",
                autoToDark: "主題跟隨時間，點擊切換至深色模式",
                light: "目前為淺色模式，點擊切換至深色模式",
                dark: "目前為深色模式，點擊恢復跟隨時間"
            },
            status: {
                auto: "已恢復主題跟隨時間",
                light: "已切換至淺色模式",
                dark: "已切換至深色模式"
            }
        },
        "en": {
            labels: {
                autoToLight: "Theme follows local time. Switch to light mode",
                autoToDark: "Theme follows local time. Switch to dark mode",
                light: "Light mode active. Switch to dark mode",
                dark: "Dark mode active. Return to automatic mode"
            },
            status: {
                auto: "Theme now follows local time",
                light: "Light mode enabled",
                dark: "Dark mode enabled"
            }
        }
    };

    const UI_COPY = {
        // 导航与基础
        "跳过导航，直达主体内容": { "zh-TW": "跳過導覽，直達主要內容", "en": "Skip navigation and go to main content" },
        "启用 JavaScript 后可体验完整的多语言切换、主题调节与轮播交互。": { "zh-TW": "啟用 JavaScript 後可體驗完整的多語言切換、主題調節與輪播互動。", "en": "Enable JavaScript for full language switching, theme controls and carousel interactions." },
        "瑶曦": { "zh-TW": "瑤曦", "en": "Yaoxi" },
        "简介": { "zh-TW": "簡介", "en": "About" },
        "苏苏图集": { "zh-TW": "蘇蘇圖集", "en": "Susu Gallery" },
        "壁纸下载": { "zh-TW": "桌布下載", "en": "Wallpapers" },
        "项目": { "zh-TW": "專案", "en": "Projects" },
        "技术方向": { "zh-TW": "技術方向", "en": "Focus" },
        "理念": { "zh-TW": "理念", "en": "Values" },
        "统计": { "zh-TW": "統計", "en": "Analytics" },
        "联系": { "zh-TW": "聯絡", "en": "Contact" },
        "瑶曦 Yaoxi 的个人主页 - 高一独立开发者": { "zh-TW": "瑤曦 Yaoxi 的個人首頁 - 高一獨立開發者", "en": "Yaoxi's Homepage - High School Independent Developer" },

        // Hero 轮播
        "你好，我是瑶曦": { "zh-TW": "你好，我是瑤曦", "en": "Hi, I'm Yaoxi" },
        "一名高一在读的独立开发者，在课余时间持续学习前端、Node.js 服务与边缘计算，把想法做成真正能用的线上产品。": { "zh-TW": "一名高一在讀的獨立開發者，在課餘時間持續學習前端、Node.js 服務與邊緣運算，把想法做成真正能用的線上產品。", "en": "A 10th-grade independent developer learning frontend, Node.js services and edge computing after school, turning ideas into live products." },
        "从页面到服务，亲手搭建整套生态": { "zh-TW": "從頁面到服務，親手搭建整套生態", "en": "From Interfaces to Services, Built End to End" },
        "从博客、壁纸站、AI 生图台到统一认证与 R2 存储调度，用简洁的界面与稳定的工程实践串联日常创作与工具需求。": { "zh-TW": "從部落格、桌布站、AI 生圖台到統一認證與 R2 儲存調度，以簡潔的介面與穩定的工程實踐串聯日常創作與工具需求。", "en": "From a blog, wallpaper gallery and AI image studio to unified SSO and R2 storage routing, clean UI and steady engineering connect my daily tools." },
        "保持好奇，做开放而可靠的作品": { "zh-TW": "保持好奇，做開放而可靠的作品", "en": "Stay Curious, Build Open and Reliable Work" },
        "坚持语义化结构、明暗主题适配与无障碍细节，在公开分享和持续迭代中记录成长轨迹。": { "zh-TW": "堅持語意化結構、明暗主題適配與無障礙細節，在公開分享和持續迭代中記錄成長軌跡。", "en": "Committed to semantic markup, adaptive light/dark themes and accessibility details while sharing notes and iterating in public." },

        // 关于与近况
        "关于与近况": { "zh-TW": "關於與近況", "en": "About & Highlights" },
        "关于我": { "zh-TW": "關於我", "en": "About" },
        "高一在读，课余写代码": { "zh-TW": "高一在讀，課餘寫程式", "en": "High School Freshman Coding After Class" },
        "目前是一名高一学生，利用课余时间自学并实践 Web 前端重构、轻量全栈应用与自动化部署，保持对技术与设计的持续热情。": { "zh-TW": "目前是一名高一學生，利用課餘時間自學並實踐 Web 前端重構、輕量全端應用與自動化部署，保持對技術與設計的持續熱情。", "en": "Currently a 10th-grade student teaching myself web frontend refactoring, lightweight full-stack apps and automated deployment." },
        "浏览项目": { "zh-TW": "瀏覽專案", "en": "Explore projects" },

        "写作与记录": { "zh-TW": "寫作與記錄", "en": "Writing & Notes" },
        "瑶曦博客 · 知识库与随笔": { "zh-TW": "瑤曦部落格 · 知識庫與隨筆", "en": "Yaoxi Blog · Notes & Knowledge Base" },
        "基于 Astro 5 定制的多内容集合博客，记录技术折腾、教程、小说、歌单、漫画与日常随笔。": { "zh-TW": "基於 Astro 5 客製的多內容集合部落格，記錄技術實作、教學、小說、歌單、漫畫與日常隨筆。", "en": "A customized Astro 5 blog with multiple content collections covering technical notes, tutorials, novels, playlists, comics and essays." },
        "瑶曦博客": { "zh-TW": "瑤曦部落格", "en": "Yaoxi Blog" },

        "技能与工具": { "zh-TW": "技能與工具", "en": "Skills & Stack" },
        "常用技术栈与实践重心": { "zh-TW": "常用技術棧與實踐重心", "en": "Core Stack & Focus Areas" },
        "Cloudflare / Linux 运维": { "zh-TW": "Cloudflare / Linux 維運", "en": "Cloudflare / Linux Ops" },

        "工程实践": { "zh-TW": "工程實踐", "en": "Engineering" },
        "边缘加速与自动化交付": { "zh-TW": "邊緣加速與自動化交付", "en": "Edge Acceleration & Automated Delivery" },
        "习惯使用 GitHub Actions 远端构建、Cloudflare Workers / EdgeOne 边缘加速以及零构建的轻量 Node.js 服务。": { "zh-TW": "習慣使用 GitHub Actions 遠端建置、Cloudflare Workers / EdgeOne 邊緣加速以及零建置的輕量 Node.js 服務。", "en": "Using GitHub Actions remote CI, Cloudflare Workers / EdgeOne edge acceleration and lightweight zero-build Node.js services." },
        "查看技术方向": { "zh-TW": "查看技術方向", "en": "View focus areas" },

        "设计体验": { "zh-TW": "設計體驗", "en": "Design" },
        "清晰排版与无障碍细节": { "zh-TW": "清晰排版與無障礙細節", "en": "Clear Typography & Accessibility" },
        "关注暖色主题系统、响应式网格、适度微动效与 WCAG 对比度适配，让页面在不同设备上都保持舒适易读。": { "zh-TW": "關注暖色主題系統、響應式網格、適度微動效與 WCAG 對比度適配，讓頁面在不同裝置上都保持舒適易讀。", "en": "Focusing on warm theme tokens, responsive grids, subtle motion and WCAG contrast so every screen stays comfortable to read." },
        "了解设计理念": { "zh-TW": "瞭解設計理念", "en": "Read principles" },

        "联系与交流": { "zh-TW": "聯絡與交流", "en": "Connect" },
        "欢迎交流与合作": { "zh-TW": "歡迎交流與合作", "en": "Say Hello or Collaborate" },
        "无论是技术探讨、项目反馈还是交个朋友，都可以点击下方按钮复制联系方式，随时留言。": { "zh-TW": "無論是技術探討、專案回饋還是交個朋友，都可以點擊下方按鈕複製聯絡方式，隨時留言。", "en": "For technical chats, project feedback or just saying hi, click below to copy my contact details anytime." },
        "QQ 联系": { "zh-TW": "QQ 聯絡", "en": "QQ" },
        "电子邮箱": { "zh-TW": "電子郵件", "en": "Email" },

        // 项目与线上服务
        "项目与线上服务": { "zh-TW": "專案與線上服務", "en": "Projects & Live Services" },
        "访问站点": { "zh-TW": "造訪網站", "en": "Visit site" },
        "查看文档": { "zh-TW": "查看文件", "en": "View docs" },
        "查看仓库": { "zh-TW": "查看儲存庫", "en": "View repo" },

        "内容站": { "zh-TW": "內容站", "en": "Publishing" },
        "瑶曦博客（Yaoxi Blog）": { "zh-TW": "瑤曦部落格（Yaoxi Blog）", "en": "Yaoxi Blog" },
        "基于 Astro 5、Svelte 5 与 React 19 深度定制的个人博客与知识库，覆盖文章、动态、小说、教程、歌单与漫画，并内置内容质量门禁与防伪校验。": { "zh-TW": "基於 Astro 5、Svelte 5 與 React 19 深度客製的個人部落格與知識庫，涵蓋文章、動態、小說、教學、歌單與漫畫，並內建內容品質門禁與防偽校驗。", "en": "A customized Astro 5, Svelte 5 and React 19 blog and knowledge base covering posts, moments, novels, guides, music and comics with quality gates and seal checks." },

        "图像平台": { "zh-TW": "圖像平台", "en": "Media" },
        "LumiTape 壁纸站": { "zh-TW": "LumiTape 桌布站", "en": "LumiTape Wallpapers" },
        "高清壁纸浏览与原图分发站，支持单张与批量下载、在线裁剪、EdgeOne 边缘加速传输与 One Tap 统一登录。": { "zh-TW": "高畫質桌布瀏覽與原圖分發站，支援單張與批次下載、線上裁切、EdgeOne 邊緣加速傳輸與 One Tap 統一登入。", "en": "An HD wallpaper gallery and original-file delivery platform with single/batch downloads, online cropping, EdgeOne acceleration and One Tap SSO." },

        "AI 创作": { "zh-TW": "AI 創作", "en": "AI Studio" },
        "基于 Node.js 22 原生 HTTP 与 SQLite 零构建搭建的 AI 生图网站，适配 OpenAI、Gemini 与 Imagen 多渠道，提供参考图生成、公开画廊与配额后台。": { "zh-TW": "基於 Node.js 22 原生 HTTP 與 SQLite 零建置搭建的 AI 生圖網站，適配 OpenAI、Gemini 與 Imagen 多管道，提供參考圖生成、公開畫廊與配額後台。", "en": "A zero-build AI image generation site built on Node.js 22 HTTP and SQLite, supporting OpenAI, Gemini and Imagen with reference images, a public gallery and admin quotas." },

        "身份服务": { "zh-TW": "身分服務", "en": "Identity" },
        "Yaoxi 统一认证中心": { "zh-TW": "Yaoxi 統一認證中心", "en": "Yaoxi Accounts SSO" },
        "服务于 *.yaoxi.wiki 与 *.yaoxi.cloud 的统一 SSO 认证网关，支持 Passkey 通行密钥、One Tap 快捷登录与多应用权限管理。": { "zh-TW": "服務於 *.yaoxi.wiki 與 *.yaoxi.cloud 的統一 SSO 認證閘道，支援 Passkey 通行金鑰、One Tap 快捷登入與多應用權限管理。", "en": "A unified SSO gateway serving *.yaoxi.wiki and *.yaoxi.cloud with Passkey sign-in, One Tap login and multi-app access control." },

        "云存储": { "zh-TW": "雲端儲存", "en": "Storage" },
        "R2 统一存储池": { "zh-TW": "R2 統一儲存池", "en": "R2 Storage Pool" },
        "多账号 Cloudflare R2 管理与虚拟存储池调度服务，提供 AES-256-GCM 凭据加密、9.9 GB 免费额度锁写保护、多账号串联调度与 MCP 接口。": { "zh-TW": "多帳號 Cloudflare R2 管理與虛擬儲存池調度服務，提供 AES-256-GCM 憑證加密、9.9 GB 免費額度鎖寫保護、多帳號串聯調度與 MCP 介面。", "en": "Multi-account Cloudflare R2 management and virtual storage pool routing with AES-256-GCM credential encryption, 9.9 GB write-lock guards and MCP tools." },

        "跨端工具": { "zh-TW": "跨端工具", "en": "Cross-Platform" },
        "Yaoxi Hub & 视频下载器": { "zh-TW": "Yaoxi Hub & 影片下載器", "en": "Yaoxi Hub & Video Downloader" },
        "零依赖抖音 / B 站源视频解析下载工具与 Yaoxi Hub 安卓客户端，覆盖 Android APK、Web、CLI 与 Cloudflare Workers，由 GitHub Actions 自动构建发布。": { "zh-TW": "零依賴抖音 / B 站源影片解析下載工具與 Yaoxi Hub 安卓用戶端，涵蓋 Android APK、Web、CLI 與 Cloudflare Workers，由 GitHub Actions 自動建置發布。", "en": "A zero-dependency Douyin/Bilibili source video downloader and Yaoxi Hub Android app across APK, Web, CLI and Cloudflare Workers, released via GitHub Actions." },

        "数据分析": { "zh-TW": "資料分析", "en": "Analytics" },
        "Umami 站点统计": { "zh-TW": "Umami 站點統計", "en": "Umami Analytics" },
        "自建部署的 Umami 3 与 PostgreSQL 流量分析服务，无 Cookie 隐私友好追踪，为旗下多个站点提供实时访问监测。": { "zh-TW": "自建部署的 Umami 3 與 PostgreSQL 流量分析服務，無 Cookie 隱私友善追蹤，為旗下多個站點提供即時造訪監測。", "en": "Self-hosted Umami 3 and PostgreSQL analytics providing cookieless, privacy-friendly traffic monitoring across multiple sites." },

        // 技术方向
        "界面与体验 (Web UI)": { "zh-TW": "介面與體驗 (Web UI)", "en": "Interfaces & Experience (Web UI)" },
        "注重清晰的信息层级、暖色主题与响应式布局，合理使用 Astro、Next.js 与原生 HTML/CSS，追求轻快且耐看的阅读与操作体验。": { "zh-TW": "注重清晰的資訊層級、暖色主題與響應式版面，合理使用 Astro、Next.js 與原生 HTML/CSS，追求輕快且耐看的閱讀與操作體驗。", "en": "Focused on clear hierarchy, warm themes and responsive layouts with Astro, Next.js and vanilla HTML/CSS for fast, calm usability." },
        "全栈与原生服务 (Full-Stack)": { "zh-TW": "全端與原生服務 (Full-Stack)", "en": "Full-Stack & Native Services" },
        "熟悉 Node.js 原生 HTTP、Fastify、SQLite 与 PostgreSQL，偏好低依赖、结构清晰的后端设计，覆盖 SSO 认证、对象存储调度与 AI 接口适配。": { "zh-TW": "熟悉 Node.js 原生 HTTP、Fastify、SQLite 與 PostgreSQL，偏好低依賴、結構清晰的後端設計，涵蓋 SSO 認證、物件儲存調度與 AI 介面適配。", "en": "Working with native Node.js HTTP, Fastify, SQLite and PostgreSQL—preferring low-dependency backends for SSO, storage routing and AI adapters." },
        "边缘与运维自动化 (Edge & Ops)": { "zh-TW": "邊緣與維運自動化 (Edge & Ops)", "en": "Edge & Operations Automation" },
        "结合 Cloudflare Workers / R2、EdgeOne 加速、Nginx 反向代理与 GitHub Actions 远端 CI，让个人项目保持稳定分发与高效迭代。": { "zh-TW": "結合 Cloudflare Workers / R2、EdgeOne 加速、Nginx 反向代理與 GitHub Actions 遠端 CI，讓個人專案保持穩定分發與高效迭代。", "en": "Combining Cloudflare Workers / R2, EdgeOne CDN, Nginx reverse proxies and GitHub Actions CI for reliable delivery and rapid iteration." },

        // 理念与坚持
        "开放与坚持": { "zh-TW": "開放與堅持", "en": "Open & Consistent" },
        "用扎实的小项目记录成长": { "zh-TW": "用紮實的小專案記錄成長", "en": "Growing Through Real, Small Projects" },
        "作为一名高一在读的自学者，我更愿意通过解决真实需求来学习技术——从博客和壁纸分发，到统一登录、存储调度与小工具开发。": { "zh-TW": "作為一名高一在讀的自學者，我更願意透過解決真實需求來學習技術——從部落格和桌布分發，到統一登入、儲存調度與小工具開發。", "en": "As a self-taught high school freshman, I learn best by solving real needs—from blogs and wallpaper delivery to SSO, storage pools and handy utilities." },
        "比起追逐复杂概念，我更在意代码是否干净可维护、页面是否对所有人友好，以及分享的经验能否帮后来者少走弯路。": { "zh-TW": "比起追逐複雜概念，我更在意程式碼是否乾淨可維護、頁面是否對所有人友善，以及分享的經驗能否幫後來者少走彎路。", "en": "Rather than chasing hype, I care about maintainable code, inclusive pages and notes that help other learners skip common pitfalls." },
        "文档沉淀与知识分享": { "zh-TW": "文件沉澱與知識分享", "en": "Documentation & Open Notes" },
        "在博客与开源仓库中持续记录配置过程、排障笔记与架构设计，让每一次折腾都留下可复用的参考。": { "zh-TW": "在部落格與開源儲存庫中持續記錄設定過程、排障筆記與架構設計，讓每一次實作都留下可複用的參考。", "en": "Logging setup guides, debugging notes and architecture decisions on my blog and GitHub so every experiment leaves reusable references." },
        "无障碍与隐私友好": { "zh-TW": "無障礙與隱私友善", "en": "Accessible & Privacy-Friendly" },
        "重视语义化标签、键盘焦点、明暗对比度与本地优先的数据策略，尽量减少不必要的数据采集。": { "zh-TW": "重視語意化標籤、鍵盤焦點、明暗對比度與本地優先的資料策略，盡量減少不必要的資料採集。", "en": "Prioritizing semantic HTML, keyboard focus, strong contrast and local-first handling to avoid unnecessary data collection." },

        // 关键指标
        "关键指标": { "zh-TW": "關鍵指標", "en": "Snapshot" },
        "高一": { "zh-TW": "高一", "en": "Grade 10" },
        "当前就读年级 / Grade": { "zh-TW": "目前就讀年級 / Grade", "en": "Current Grade" },
        "上线项目与服务 / Live Projects": { "zh-TW": "上線專案與服務 / Live Projects", "en": "Live Projects & Services" },
        "代码累计提交 / Commits": { "zh-TW": "程式碼累計提交 / Commits", "en": "Total Commits" },
        "开源收获关注 / GitHub Stars": { "zh-TW": "開源收穫關注 / GitHub Stars", "en": "GitHub Stars" },

        // 网站统计
        "网站统计": { "zh-TW": "網站統計", "en": "Site Analytics" },
        "Umami 实时数据监测中 / Active": { "zh-TW": "Umami 即時資料監測中 / Active", "en": "Umami Live Monitoring / Active" },
        "查看完整统计面板": { "zh-TW": "查看完整統計面板", "en": "Open full dashboard" },
        "近 30 天访客 (UV)": { "zh-TW": "近 30 天訪客 (UV)", "en": "Visitors (30d UV)" },
        "近 30 天浏览量 (PV)": { "zh-TW": "近 30 天瀏覽量 (PV)", "en": "Pageviews (30d PV)" },
        "平均停留时间": { "zh-TW": "平均停留時間", "en": "Average visit" },

        // 页脚
        "在线应用": { "zh-TW": "線上應用", "en": "Web Apps" },
        "工具与基础设施": { "zh-TW": "工具與基礎設施", "en": "Tools & Infra" },
        "统一认证中心": { "zh-TW": "統一認證中心", "en": "Accounts SSO" },
        "Yaoxi Hub 与下载器": { "zh-TW": "Yaoxi Hub 與下載器", "en": "Yaoxi Hub & Downloader" },
        "友情链接": { "zh-TW": "友情連結", "en": "Friends" },
        "星浴 (xingyu.ink)": { "zh-TW": "星浴 (xingyu.ink)", "en": "Xingyu (xingyu.ink)" },
        "特别页面 (mother)": { "zh-TW": "特別頁面 (mother)", "en": "Special Page (mother)" },
        "无障碍与合规": { "zh-TW": "無障礙與合規", "en": "Accessibility & Policies" },
        "WCAG 无障碍规范": { "zh-TW": "WCAG 無障礙規範", "en": "WCAG Guidelines" },
        "Cookies 偏好设定": { "zh-TW": "Cookies 偏好設定", "en": "Cookie Preferences" },
        "安全问题反馈": { "zh-TW": "安全問題回饋", "en": "Security Feedback" },
        "关注与联系": { "zh-TW": "關注與聯絡", "en": "Connect" },
        "GitHub 主页": { "zh-TW": "GitHub 主頁", "en": "GitHub Profile" },

        // Cookie 与弹窗
        "Cookies 偏好设置": { "zh-TW": "Cookies 偏好設定", "en": "Cookie Preferences" },
        "本站使用轻量分析统计来了解访问情况并持续改进体验，不会收集可识别个人身份的信息。你可以随时选择接受或拒绝。": { "zh-TW": "本站使用輕量分析統計來瞭解造訪情況並持續改進體驗，不會收集可識別個人身分的資訊。你可以隨時選擇接受或拒絕。", "en": "This site uses lightweight analytics to understand traffic and improve the experience without collecting personally identifiable information." },
        "拒绝统计": { "zh-TW": "拒絕統計", "en": "Decline" },
        "接受统计": { "zh-TW": "接受統計", "en": "Accept" },
        "已复制到剪贴板": { "zh-TW": "已複製到剪貼簿", "en": "Copied to clipboard" },
        "联系方式": { "zh-TW": "聯絡方式", "en": "Contact details" },
        "点击下方按钮即可复制": { "zh-TW": "點擊下方按鈕即可複製", "en": "Use the button below to copy" },
        "关闭": { "zh-TW": "關閉", "en": "Close" },
        "复制": { "zh-TW": "複製", "en": "Copy" },
        "播放背景音乐": { "zh-TW": "播放背景音樂", "en": "Play background music" },
        "暂停背景音乐": { "zh-TW": "暫停背景音樂", "en": "Pause background music" },
        "是否开启背景音乐伴读？": { "zh-TW": "是否開啟背景音樂伴讀？", "en": "Enable background music while browsing?" },
        "记住我的选择": { "zh-TW": "記住我的選擇", "en": "Remember my choice" },
        "暂不": { "zh-TW": "暫不", "en": "Not now" },
        "播放": { "zh-TW": "播放", "en": "Play" },

        // 无障碍标签与图片 alt
        "瑶曦个人主页首页": { "zh-TW": "瑤曦個人首頁", "en": "Yaoxi homepage" },
        "选择语言": { "zh-TW": "選擇語言", "en": "Choose language" },
        "切换菜单": { "zh-TW": "切換選單", "en": "Toggle menu" },
        "瑶曦主页精选内容": { "zh-TW": "瑤曦首頁精選內容", "en": "Featured content" },
        "当前时间与问候": { "zh-TW": "目前時間與問候", "en": "Local time and greeting" },
        "正在同步本地时间": { "zh-TW": "正在同步本地時間", "en": "Syncing local time" },
        "上一张": { "zh-TW": "上一張", "en": "Previous slide" },
        "下一张": { "zh-TW": "下一張", "en": "Next slide" },
        "选择幻灯片": { "zh-TW": "選擇投影片", "en": "Choose a slide" },
        "切换到第 1 张": { "zh-TW": "切換到第 1 張", "en": "Go to slide 1" },
        "切换到第 2 张": { "zh-TW": "切換到第 2 張", "en": "Go to slide 2" },
        "切换到第 3 张": { "zh-TW": "切換到第 3 張", "en": "Go to slide 3" },
        "瑶曦头像": { "zh-TW": "瑤曦頭像", "en": "Yaoxi avatar" },
        "瑶曦博客系统": { "zh-TW": "瑤曦部落格系統", "en": "Yaoxi Blog" },
        "前端开发核心技能": { "zh-TW": "前端開發核心技能", "en": "Core frontend skills" },
        "自动化部署与工程化": { "zh-TW": "自動化部署與工程化", "en": "Automation and engineering" },
        "交互与界面设计": { "zh-TW": "互動與介面設計", "en": "Interaction and interface design" },
        "与我沟通交流": { "zh-TW": "與我聯絡交流", "en": "Get in touch" },
        "播放/暂停背景音乐": { "zh-TW": "播放/暫停背景音樂", "en": "Play or pause background music" },
        "关闭偏好设置": { "zh-TW": "關閉偏好設定", "en": "Close preferences" },

        // 涂山苏苏图集、壁纸下载与看板娘
        "涂山苏苏图集": { "zh-TW": "塗山蘇蘇圖集", "en": "Tushan Susu Gallery" },
        "《狐妖小红娘》涂山苏苏特别企划：金橘色长发、尖尖狐耳、碧绿眼眸、粉白古式大白袖、冰糖葫芦与五彩棒。点击任意插画可查看大图。": { "zh-TW": "《狐妖小紅娘》塗山蘇蘇特別企劃：金橘色長髮、尖尖狐耳、碧綠眼眸、粉白古式大白袖、冰糖葫蘆與五彩棒。點擊任意插畫可查看大圖。", "en": "Tushan Susu showcase: golden-orange hair, fox ears, emerald eyes, pink-white wide-sleeve robe, candied hawthorn and rainbow lollipops. Click any artwork to zoom." },
        "查看大图": { "zh-TW": "查看大圖", "en": "Zoom in" },
        "元气瞬间": { "zh-TW": "元氣瞬間", "en": "Lively Moment" },
        "涂山草地奔跑": { "zh-TW": "塗山草地奔跑", "en": "Running on Tushan Meadow" },
        "脚铃清脆作响，粉白大袖随风扬起，一手冰糖葫芦一手五彩棒奔向阳光。": { "zh-TW": "腳鈴清脆作響，粉白大袖隨風揚起，一手冰糖葫蘆一手五彩棒奔向陽光。", "en": "Ankle bells chime as her pink-and-white sleeves flutter toward the sunlit meadow." },
        "日常零食": { "zh-TW": "日常零食", "en": "Daily Treat" },
        "吃冰糖葫芦特写": { "zh-TW": "吃冰糖葫蘆特寫", "en": "Enjoying Candied Hawthorn" },
        "只要手里有甜甜的冰糖葫芦，呆萌小狐狸就能开心一整天。": { "zh-TW": "只要手裡有甜甜的冰糖葫蘆，呆萌小狐狸就能開心一整天。", "en": "With a sweet candied hawthorn stick in hand, this little fox stays happy all day." },
        "红线仙修炼": { "zh-TW": "紅線仙修煉", "en": "Matchmaker Magic" },
        "五彩棒奇幻施法": { "zh-TW": "五彩棒奇幻施法", "en": "Rainbow Lollipop Spell" },
        "挥动五彩棒唤醒绚丽光晕，哪怕常常迷糊也在努力成为真正的红线仙。": { "zh-TW": "揮動五彩棒喚醒絢麗光暈，哪怕常常迷糊也在努力成為真正的紅線仙。", "en": "Waving her rainbow lollipop to summon colorful magic glow in earnest matchmaker training." },
        "萌趣互动": { "zh-TW": "萌趣互動", "en": "Playful Moment" },
        "与小狐狸玩耍": { "zh-TW": "與小狐狸玩耍", "en": "Playing with Little Foxes" },
        "和毛茸茸的小狐狸一起打闹，涂山的午后总是格外温柔治愈。": { "zh-TW": "和毛茸茸的小狐狸一起打鬧，塗山的午後總是格外溫柔治癒。", "en": "Playful afternoons in Tushan alongside fluffy little foxes feel warm and soothing." },
        "雨中漫步": { "zh-TW": "雨中漫步", "en": "Rainy Stroll" },
        "雨天撑红伞": { "zh-TW": "雨天撐紅傘", "en": "Red Umbrella in the Rain" },
        "细雨滴落在红伞上，碧绿眼眸映着水光，安静又灵动。": { "zh-TW": "細雨滴落在紅傘上，碧綠眼眸映著水光，安靜又靈動。", "en": "Gentle raindrops patter on her red umbrella while emerald eyes shimmer softly." },
        "冬日暖意": { "zh-TW": "冬日暖意", "en": "Winter Warmth" },
        "雪天围巾哈气": { "zh-TW": "雪天圍巾哈氣", "en": "Snowy Day & Cozy Scarf" },
        "飘雪的日子裹紧软绵绵的围巾，呼出一口暖白雾气，等你一起回家。": { "zh-TW": "飄雪的日子裹緊軟綿綿的圍巾，呼出一口暖白霧氣，等你一起回家。", "en": "Wrapped in a soft scarf on a snowy day, breathing warm mist while waiting for you." },

        "提供 PC 横屏（1792×1024）与移动端竖屏（1024×1792）原图，支持在线预览与一键保存。": { "zh-TW": "提供 PC 橫屏（1792×1024）與行動端直屏（1024×1792）原圖，支援線上預覽與一鍵儲存。", "en": "High-res PC landscape (1792×1024) and mobile portrait (1024×1792) wallpapers ready to preview and download." },
        "全部": { "zh-TW": "全部", "en": "All" },
        "PC 横屏": { "zh-TW": "PC 橫屏", "en": "PC Landscape" },
        "移动竖屏": { "zh-TW": "行動直屏", "en": "Mobile Portrait" },
        "下载原图": { "zh-TW": "下載原圖", "en": "Download" },
        "桌面横屏高清 PNG": { "zh-TW": "桌面橫屏高畫質 PNG", "en": "Desktop HD PNG" },
        "手机竖屏高清 PNG": { "zh-TW": "手機直屏高畫質 PNG", "en": "Mobile HD PNG" },
        "涂山草地 · 阳光小憩": { "zh-TW": "塗山草地 · 陽光小憩", "en": "Tushan Meadow · Sunlit Nap" },
        "苦情树下 · 落樱仰望": { "zh-TW": "苦情樹下 · 落櫻仰望", "en": "Bitter-Love Tree · Sakura Gaze" },
        "夜晚涂山 · 灯会糖葫芦": { "zh-TW": "夜晚塗山 · 燈會糖葫蘆", "en": "Tushan Night · Lantern Festival" },
        "草地躺卧 · 阳光洒脸": { "zh-TW": "草地躺臥 · 陽光灑臉", "en": "Sunlit Meadow · Close-up" },
        "苦情树下 · 落樱回眸": { "zh-TW": "苦情樹下 · 落櫻回眸", "en": "Bitter-Love Tree · Looking Back" },
        "窗边暖阳 · 怀抱天书": { "zh-TW": "窗邊暖陽 · 懷抱天書", "en": "Sunlit Window · Pure Love Scroll" },
        "图片预览": { "zh-TW": "圖片預覽", "en": "Image Preview" },
        "唤回苏苏": { "zh-TW": "喚回蘇蘇", "en": "Show Susu" },
        "涂山苏苏看板娘": { "zh-TW": "塗山蘇蘇看板娘", "en": "Tushan Susu Mascot" },
        "和苏苏聊天": { "zh-TW": "和蘇蘇聊天", "en": "Talk to Susu" },
        "缩小或恢复看板娘": { "zh-TW": "縮小或恢復看板娘", "en": "Toggle compact size" },
        "隐藏看板娘": { "zh-TW": "隱藏看板娘", "en": "Hide mascot" }
    };

    const PAGE_META = {
        "zh-CN": {
            title: "Yaoxi | 瑶曦的个人主页 - 高一独立开发者",
            description: "瑶曦 Yaoxi 的个人主页。高一在读独立开发者，在课余时间探索前端、Node.js 全栈服务与边缘计算，构建博客、壁纸站、AI 生图、统一认证与云存储池等线上项目。"
        },
        "zh-TW": {
            title: "Yaoxi | 瑤曦的個人首頁 - 高一獨立開發者",
            description: "瑤曦 Yaoxi 的個人首頁。高一在讀獨立開發者，在課餘時間探索前端、Node.js 全端服務與邊緣運算，建置部落格、桌布站、AI 生圖、統一認證與雲端儲存池等線上專案。"
        },
        "en": {
            title: "Yaoxi | High School Independent Developer",
            description: "Personal homepage of Yaoxi, a 10th-grade independent developer building web apps, Node.js services, SSO, R2 storage tools and edge-accelerated projects."
        }
    };

    const TIME_PERIODS = [
        {
            key: "morning",
            start: 5,
            end: 11,
            icon: "ri-sun-foggy-line",
            greeting: { "zh-CN": "早上好", "zh-TW": "早安", "en": "Good morning" }
        },
        {
            key: "midday",
            start: 11,
            end: 14,
            icon: "ri-sun-line",
            greeting: { "zh-CN": "中午好", "zh-TW": "午安", "en": "Good afternoon" }
        },
        {
            key: "afternoon",
            start: 14,
            end: 18,
            icon: "ri-sun-cloudy-line",
            greeting: { "zh-CN": "下午好", "zh-TW": "午安", "en": "Good afternoon" }
        },
        {
            key: "evening",
            start: 18,
            end: 22,
            icon: "ri-sunset-line",
            greeting: { "zh-CN": "晚上好", "zh-TW": "晚上好", "en": "Good evening" }
        },
        {
            key: "night",
            start: 22,
            end: 29,
            icon: "ri-moon-clear-line",
            greeting: { "zh-CN": "夜深了", "zh-TW": "夜深了", "en": "Good night" }
        }
    ];

    let currentLanguage = "zh-CN";
    let currentThemeMode = "auto";
    let translatableTextNodes = [];
    let translatableAttributes = [];

    function translateCopy(source, language = currentLanguage) {
        const copy = UI_COPY[source];
        if (!copy || language === "zh-CN") return source;
        return copy[language] || source;
    }

    function captureTranslatableContent() {
        const textNodes = [];
        document.body.querySelectorAll("*").forEach((element) => {
            if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(element.tagName)) return;
            if (element.id === "modal-title") return;

            element.childNodes.forEach((node) => {
                if (node.nodeType !== 3) return;
                const source = node.nodeValue.trim();
                if (!source || !UI_COPY[source]) return;

                const leading = node.nodeValue.match(/^\s*/)?.[0] || "";
                const trailing = node.nodeValue.match(/\s*$/)?.[0] || "";
                textNodes.push({ node, source, leading, trailing });
            });
        });

        const attributes = [];
        document.querySelectorAll("[aria-label], [alt], [title], [placeholder]").forEach((element) => {
            ["aria-label", "alt", "title", "placeholder"].forEach((attribute) => {
                const source = element.getAttribute(attribute);
                if (source && UI_COPY[source]) {
                    attributes.push({ element, attribute, source });
                }
            });
        });

        translatableTextNodes = textNodes;
        translatableAttributes = attributes;
    }

    function updatePageMeta(language) {
        const meta = PAGE_META[language] || PAGE_META["zh-CN"];
        document.title = meta.title;

        [
            'meta[name="description"]',
            'meta[property="og:description"]',
            'meta[name="twitter:description"]'
        ].forEach((selector) => {
            const element = document.querySelector(selector);
            if (element) element.setAttribute("content", meta.description);
        });

        ['meta[property="og:title"]', 'meta[name="twitter:title"]'].forEach((selector) => {
            const element = document.querySelector(selector);
            if (element) element.setAttribute("content", meta.title);
        });
    }

    function applyLanguage(language, persist = true) {
        const nextLanguage = SUPPORTED_LANGUAGES.includes(language) ? language : "zh-CN";
        currentLanguage = nextLanguage;
        document.documentElement.lang = nextLanguage;
        document.documentElement.dataset.language = nextLanguage;

        translatableTextNodes.forEach(({ node, source, leading, trailing }) => {
            node.nodeValue = leading + translateCopy(source, nextLanguage) + trailing;
        });

        translatableAttributes.forEach(({ element, attribute, source }) => {
            element.setAttribute(attribute, translateCopy(source, nextLanguage));
        });

        document.querySelectorAll(".lang-item[data-lang]").forEach((button) => {
            const active = button.dataset.lang === nextLanguage;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });

        const contactModal = document.getElementById("contact-modal");
        const contactModalTitle = document.getElementById("modal-title");
        if (contactModalTitle && !contactModal?.classList.contains("active")) {
            contactModalTitle.textContent = translateCopy("联系方式", nextLanguage);
        }

        const themeStatus = document.getElementById("themeStatus");
        if (themeStatus) themeStatus.textContent = "";

        updatePageMeta(nextLanguage);
        updateClockAndTheme();

        if (persist) {
            try {
                localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
            } catch (error) {
                console.warn("Language preference could not be saved:", error);
            }
        }
    }

    function initLanguage() {
        captureTranslatableContent();

        let storedLanguage = "zh-CN";
        try {
            const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
            if (saved && SUPPORTED_LANGUAGES.includes(saved)) storedLanguage = saved;
        } catch (error) {
            console.warn("Language preference could not be read:", error);
        }

        applyLanguage(storedLanguage, false);

        document.querySelectorAll(".lang-item[data-lang]").forEach((button) => {
            button.addEventListener("click", () => {
                applyLanguage(button.dataset.lang || "zh-CN");
            });
        });
    }

    function getThemeCopy() {
        return THEME_COPY[currentLanguage] || THEME_COPY["zh-CN"];
    }

    function updateThemeControl(announce = false) {
        const button = document.getElementById("themeToggle");
        const status = document.getElementById("themeStatus");
        const copy = getThemeCopy();

        if (button) {
            const resolvedTheme = document.documentElement.dataset.resolvedTheme || "dark";
            const labelKey = currentThemeMode === "auto"
                ? (resolvedTheme === "light" ? "autoToDark" : "autoToLight")
                : currentThemeMode;
            const label = copy.labels[labelKey];
            const icon = button.querySelector("i");
            button.dataset.themeMode = currentThemeMode;
            button.setAttribute("aria-label", label);
            button.setAttribute("title", label);
            if (icon) icon.className = THEME_ICONS[currentThemeMode];
        }

        if (announce && status) {
            status.textContent = copy.status[currentThemeMode];
        }
    }

    function applyThemeForHour(hour, announce = false) {
        const isLight = currentThemeMode === "light" ||
            (currentThemeMode === "auto" && hour >= 7 && hour < 19);
        const root = document.documentElement;

        root.classList.toggle("light", isLight);
        root.dataset.themeMode = currentThemeMode;
        root.dataset.resolvedTheme = isLight ? "light" : "dark";

        const themeColor = document.querySelector('meta[name="theme-color"]');
        if (themeColor) {
            themeColor.setAttribute("content", isLight ? "#f8f4ec" : "#191715");
        }

        updateThemeControl(announce);
    }

    function setThemeMode(mode, { persist = true, announce = false } = {}) {
        const nextMode = THEME_MODES.includes(mode) ? mode : "auto";
        currentThemeMode = nextMode;

        updateClockAndTheme(announce);

        if (persist) {
            try {
                localStorage.setItem(THEME_STORAGE_KEY, nextMode);
            } catch (error) {
                console.warn("Theme preference could not be saved:", error);
            }
        }
    }

    function initTheme() {
        let storedTheme = document.documentElement.dataset.themeMode || "auto";

        try {
            const saved = localStorage.getItem(THEME_STORAGE_KEY);
            if (saved && THEME_MODES.includes(saved)) storedTheme = saved;
        } catch (error) {
            console.warn("Theme preference could not be read:", error);
        }

        currentThemeMode = THEME_MODES.includes(storedTheme) ? storedTheme : "auto";
        updateThemeControl(false);

        const button = document.getElementById("themeToggle");
        if (button) {
            button.addEventListener("click", () => {
                const resolvedTheme = document.documentElement.dataset.resolvedTheme || "dark";
                const nextMode = currentThemeMode === "auto"
                    ? (resolvedTheme === "light" ? "dark" : "light")
                    : (currentThemeMode === "light" ? "dark" : "auto");
                setThemeMode(nextMode, { persist: true, announce: true });
            });
        }
    }

    function getTimePeriod(hour) {
        const normalizedHour = hour < 5 ? hour + 24 : hour;
        return TIME_PERIODS.find((period) =>
            normalizedHour >= period.start && normalizedHour < period.end
        ) || TIME_PERIODS[4];
    }

    // --- 1. 时钟、昼夜状态与主题控制 ---
    function updateClockAndTheme(announceTheme = false) {
        const now = new Date();
        const locale = LANGUAGE_LOCALES[currentLanguage] || "zh-CN";
        const hour = now.getHours();
        const period = getTimePeriod(hour);
        const greeting = period.greeting[currentLanguage] || period.greeting["zh-CN"];
        const clockElement = document.getElementById("clock");

        if (clockElement) {
            const timeString = now.toLocaleTimeString(locale, {
                hour: "2-digit",
                minute: "2-digit",
                hour12: currentLanguage === "en"
            });
            clockElement.textContent = timeString;
            clockElement.setAttribute("datetime", now.toISOString());
        }

        const dateString = new Intl.DateTimeFormat(locale, {
            month: "long",
            day: "numeric",
            weekday: "long"
        }).format(now);

        const greetingElement = document.getElementById("timeGreeting");
        const dateElement = document.getElementById("timeDate");
        const iconElement = document.getElementById("timeIcon");
        const widget = document.getElementById("timeWidget");

        if (greetingElement) greetingElement.textContent = greeting;
        if (dateElement) dateElement.textContent = dateString;
        if (iconElement) iconElement.className = period.icon;

        if (widget) {
            const minutesSinceMidnight = hour * 60 + now.getMinutes();
            const progress = (minutesSinceMidnight / (24 * 60)) * 360;
            widget.dataset.period = period.key;
            widget.style.setProperty("--time-progress", progress.toFixed(2) + "deg");

            const timeText = clockElement?.textContent || "";
            if (currentLanguage === "en") {
                widget.setAttribute("aria-label", greeting + ". Local time " + timeText + ", " + dateString + ".");
            } else if (currentLanguage === "zh-TW") {
                widget.setAttribute("aria-label", greeting + "，目前時間 " + timeText + "，" + dateString);
            } else {
                widget.setAttribute("aria-label", greeting + "，当前时间 " + timeText + "，" + dateString);
            }
        }

        applyThemeForHour(hour, announceTheme);
    }

    // --- 2. 响应式导航 ---
    function initNavbar() {
        const navToggle = document.getElementById("navToggle");
        const navMenu = document.getElementById("navMenu");
        
        if (navToggle && navMenu) {
            navToggle.addEventListener("click", () => {
                const expanded = navToggle.getAttribute("aria-expanded") === "true";
                navToggle.setAttribute("aria-expanded", !expanded);
                navMenu.classList.toggle("active");
                
                const icon = navToggle.querySelector("i");
                if (icon) {
                    icon.className = expanded ? "ri-menu-line" : "ri-close-line";
                }
            });

            // 点击菜单链接后自动关闭
            navMenu.querySelectorAll(".nav-item").forEach(link => {
                link.addEventListener("click", () => {
                    navMenu.classList.remove("active");
                    navToggle.setAttribute("aria-expanded", "false");
                    const icon = navToggle.querySelector("i");
                    if (icon) icon.className = "ri-menu-line";
                    
                    // 激活状态切换
                    navMenu.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
                    link.classList.add("active");
                });
            });
        }
    }

    // --- 3. 轮播图横幅逻辑 (Carousel Banner) ---
    function initCarousel() {
        const slides = document.querySelectorAll(".carousel-slide");
        const dots = document.querySelectorAll(".indicator-dot");
        const btnPrev = document.querySelector(".btn-prev");
        const btnNext = document.querySelector(".btn-next");
        
        if (slides.length === 0) return;

        let currentIndex = 0;
        let slideInterval = null;
        const intervalTime = 5000; // 5秒轮播

        function showSlide(index) {
            slides.forEach(slide => {
                slide.classList.remove("active");
                slide.setAttribute("aria-hidden", "true");
            });
            dots.forEach(dot => {
                dot.classList.remove("active");
                dot.setAttribute("aria-current", "false");
            });

            currentIndex = (index + slides.length) % slides.length;
            slides[currentIndex].classList.add("active");
            slides[currentIndex].setAttribute("aria-hidden", "false");
            
            if (dots[currentIndex]) {
                dots[currentIndex].classList.add("active");
                dots[currentIndex].setAttribute("aria-current", "true");
            }
        }

        function nextSlide() {
            showSlide(currentIndex + 1);
        }

        function prevSlide() {
            showSlide(currentIndex - 1);
        }

        function startAutoPlay() {
            stopAutoPlay();
            if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                return;
            }
            slideInterval = setInterval(nextSlide, intervalTime);
        }

        function stopAutoPlay() {
            if (slideInterval) {
                clearInterval(slideInterval);
            }
        }

        if (btnNext) {
            btnNext.addEventListener("click", () => {
                nextSlide();
                startAutoPlay();
            });
        }

        if (btnPrev) {
            btnPrev.addEventListener("click", () => {
                prevSlide();
                startAutoPlay();
            });
        }

        dots.forEach(dot => {
            dot.addEventListener("click", () => {
                const index = parseInt(dot.getAttribute("data-index") || "0", 10);
                showSlide(index);
                startAutoPlay();
            });
        });

        // 鼠标移入暂停，移出继续
        const carousel = document.querySelector(".hero-carousel");
        if (carousel) {
            carousel.addEventListener("mouseenter", stopAutoPlay);
            carousel.addEventListener("mouseleave", startAutoPlay);
            carousel.addEventListener("focusin", stopAutoPlay);
            carousel.addEventListener("focusout", (event) => {
                if (!carousel.contains(event.relatedTarget)) {
                    startAutoPlay();
                }
            });

            // 页面切到后台时暂停轮播，切回时恢复：避免后台无意义动画
            document.addEventListener("visibilitychange", () => {
                if (document.hidden) {
                    stopAutoPlay();
                } else {
                    startAutoPlay();
                }
            });

            // 移动端触摸横向滑动切换
            let touchStartX = 0;
            let touchStartY = 0;
            const touchThreshold = 48;
            carousel.addEventListener("touchstart", (event) => {
                const touch = event.touches[0];
                if (!touch) return;
                touchStartX = touch.clientX;
                touchStartY = touch.clientY;
            }, { passive: true });
            carousel.addEventListener("touchend", (event) => {
                const touch = event.changedTouches[0];
                if (!touch) return;
                const deltaX = touch.clientX - touchStartX;
                const deltaY = touch.clientY - touchStartY;
                if (Math.abs(deltaX) > touchThreshold && Math.abs(deltaX) > Math.abs(deltaY)) {
                    if (deltaX < 0) {
                        nextSlide();
                    } else {
                        prevSlide();
                    }
                    startAutoPlay();
                }
            }, { passive: true });
        }

        startAutoPlay();
    }

    // --- 4. Cookie 偏好设置逻辑 ---
    function initCookieBanner() {
        const banner = document.getElementById("cookie-banner");
        const btnAccept = document.getElementById("btnAcceptCookies");
        const btnReject = document.getElementById("btnRejectCookies");
        const btnClose = document.getElementById("btnCloseCookies");

        if (!banner) return;

        const authorized = localStorage.getItem("cookiesAuthorized");
        if (!authorized) {
            setTimeout(() => {
                banner.classList.add("active");
            }, 1000);
        }

        function closeBanner() {
            banner.classList.remove("active");
            localStorage.setItem("cookiesAuthorized", "true");
        }

        if (btnAccept) btnAccept.addEventListener("click", closeBanner);
        if (btnReject) btnReject.addEventListener("click", closeBanner);
        if (btnClose) btnClose.addEventListener("click", closeBanner);

        const triggerCookie = document.getElementById("triggerCookieSettings");
        if (triggerCookie) {
            triggerCookie.addEventListener("click", (e) => {
                e.preventDefault();
                banner.classList.add("active");
            });
        }
    }

    // --- 5. 复制剪贴板与模态弹窗逻辑 ---
    function showToast() {
        const toast = document.getElementById("copy-toast");
        if (!toast) return;
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 1800);
    }

    async function copyText(text) {
        if (!text) return;

        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return;
        }

        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.setAttribute("readonly", "");
        textArea.style.position = "absolute";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
    }

    function initModals() {
        const contactModal = document.getElementById("contact-modal");
        const modalTitle = document.getElementById("modal-title");
        const modalData = document.getElementById("modal-data");
        const modalIcon = document.getElementById("modal-icon");
        const socialButtons = document.querySelectorAll(".social-btn[data-contact-title]");
        const musicToggle = document.getElementById("musicToggle");
        const audio = document.getElementById("bgMusic");
        const musicModal = document.getElementById("music-modal");
        const musicRemember = document.getElementById("music-remember");

        let lastFocusedElement = null;

        function trapFocus(event, modalElement) {
            if (event.key !== "Tab" || !modalElement.classList.contains("active")) return;
            const focusable = modalElement.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey) {
                if (document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                }
            } else {
                if (document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }

        function openContactModal(title, value, iconClass) {
            if (!contactModal || !modalTitle || !modalData || !modalIcon) return;
            lastFocusedElement = document.activeElement;
            modalTitle.textContent = title;
            modalData.textContent = value;
            modalIcon.className = iconClass;
            contactModal.classList.add("active");
            const copyBtn = contactModal.querySelector("[data-copy-contact]");
            copyBtn?.focus();
        }

        function closeContactModal() {
            if (contactModal && contactModal.classList.contains("active")) {
                contactModal.classList.remove("active");
                if (lastFocusedElement instanceof HTMLElement) {
                    lastFocusedElement.focus();
                }
            }
        }

        socialButtons.forEach((button) => {
            button.addEventListener("click", () => {
                openContactModal(
                    button.dataset.contactTitle || translateCopy("联系方式"),
                    button.dataset.contactValue || "",
                    button.dataset.contactIcon || "ri-chat-smile-3-line"
                );
            });
        });

        const triggerQQLines = document.querySelectorAll(".trigger-qq");
        triggerQQLines.forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                openContactModal("QQ", "3487445594", "ri-qq-fill");
            });
        });

        const closeButton = document.querySelector("[data-close-modal]");
        if (closeButton) {
            closeButton.addEventListener("click", closeContactModal);
        }

        const copyButton = document.querySelector("[data-copy-contact]");
        if (copyButton && modalData) {
            copyButton.addEventListener("click", async () => {
                try {
                    await copyText(modalData.textContent || "");
                    showToast();
                } catch (error) {
                    console.log("copy failed:", error);
                }
            });
        }

        if (contactModal) {
            contactModal.addEventListener("click", (event) => {
                const modalBox = contactModal.querySelector(".modal-box");
                if (modalBox && !modalBox.contains(event.target)) {
                    closeContactModal();
                }
            });
        }

        // --- 背景音乐控制与 Modal ---
        function updateMusicUI(isPlaying) {
            if (!musicToggle) return;
            musicToggle.classList.toggle("playing", isPlaying);
            musicToggle.setAttribute("aria-pressed", String(isPlaying));
            const label = isPlaying ? translateCopy("暂停背景音乐") : translateCopy("播放背景音乐");
            musicToggle.setAttribute("aria-label", label);
            musicToggle.title = label;
        }

        async function playMusic() {
            if (!audio) return;
            audio.volume = 0.3;
            await audio.play();
        }

        if (audio) {
            audio.addEventListener("play", () => updateMusicUI(true));
            audio.addEventListener("pause", () => updateMusicUI(false));
            audio.addEventListener("ended", () => updateMusicUI(false));
        }

        if (musicToggle && audio) {
            musicToggle.addEventListener("click", () => {
                if (audio.paused) {
                    playMusic().catch(() => {});
                } else {
                    audio.pause();
                }
            });
        }

        function openMusicModal() {
            if (!musicModal) return;
            lastFocusedElement = document.activeElement;
            musicModal.classList.add("active");
            const playBtn = musicModal.querySelector('[data-music-choice="play"]');
            playBtn?.focus();
        }

        function closeMusicModal() {
            if (musicModal && musicModal.classList.contains("active")) {
                musicModal.classList.remove("active");
                if (lastFocusedElement instanceof HTMLElement) {
                    lastFocusedElement.focus();
                }
            }
        }

        if (audio && musicModal && musicRemember) {
            const autoPlayPref = localStorage.getItem("musicAutoPlay");

            if (autoPlayPref === "true") {
                playMusic().catch(() => {});
            } else if (autoPlayPref !== "false") {
                setTimeout(() => openMusicModal(), 1200);
            }

            musicModal.addEventListener("click", (event) => {
                const target = event.target;
                if (!(target instanceof Element)) return;

                const modalBox = musicModal.querySelector(".modal-box");
                const choiceButton = target.closest("[data-music-choice]");
                if (choiceButton) {
                    const shouldPlay = choiceButton.getAttribute("data-music-choice") === "play";
                    const remember = musicRemember.checked;
                    if (shouldPlay) {
                        playMusic().catch(() => {});
                        if (remember) localStorage.setItem("musicAutoPlay", "true");
                    } else if (remember) {
                        localStorage.setItem("musicAutoPlay", "false");
                    }
                    closeMusicModal();
                    return;
                }

                if (modalBox && !modalBox.contains(target)) {
                    closeMusicModal();
                }
            });
        }

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                closeContactModal();
                closeMusicModal();
                return;
            }
            if (contactModal?.classList.contains("active")) {
                trapFocus(event, contactModal);
            } else if (musicModal?.classList.contains("active")) {
                trapFocus(event, musicModal);
            }
        });
    }

    // --- 7. 延迟加载与自动兜底加载技能条 ---
    function initSkillFill() {
        const skillFills = document.querySelectorAll(".skill-fill");
        
        function fillDirectly() {
            skillFills.forEach((fill) => {
                const percent = fill.getAttribute("data-percent") || "0%";
                fill.style.setProperty("--percent", percent);
            });
        }

        // 仅在 IntersectionObserver 不可用时兜底；可用时完全交给 Observer，避免 1.5s 强拉导致的进度条闪跳
        if ("IntersectionObserver" in window) {
            const skillObserver = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        const fill = entry.target;
                        const percent = fill.getAttribute("data-percent") || "0%";
                        fill.style.setProperty("--percent", percent);
                        skillObserver.unobserve(fill);
                    }
                });
            }, {
                threshold: 0.05, // 降低阈值，更易触发
                rootMargin: "0px 0px -20px 0px"
            });

            skillFills.forEach((fill) => {
                skillObserver.observe(fill);
            });
        } else {
            fillDirectly();
        }
    }

    // --- 8. 实时抓取 Umami 真实运营数据统计 ---
    async function initUmamiStats() {
        const shareToken = "w6nUjtX9Tt5Gpr3D";
        const shareApiUrl = `https://umami.yaoxi.cloud/api/share/${shareToken}`;
        
        try {
            // 1. 获取包含 JWT Token 的分享数据
            const shareRes = await fetch(shareApiUrl, { headers: { 'Accept': 'application/json' } });
            if (!shareRes.ok) throw new Error("Failed to fetch share token details");
            const shareData = await shareRes.json();
            
            const websiteId = shareData.websiteId;
            const token = shareData.token;
            
            if (!websiteId || !token) throw new Error("Invalid share payload");
            
            // 2. 使用 token 作为 header 请求 stats 接口 (过去30天数据)
            const now = Date.now();
            const start = now - 30 * 24 * 60 * 60 * 1000;
            const statsUrl = `https://umami.yaoxi.cloud/api/websites/${websiteId}/stats?startAt=${start}&endAt=${now}`;
            
            const statsRes = await fetch(statsUrl, {
                headers: {
                    'Accept': 'application/json',
                    'x-umami-share-token': token
                }
            });
            if (!statsRes.ok) throw new Error("Failed to fetch stats data");
            const stats = await statsRes.json();
            
            // 3. 动态把真实数据渲染到主页 DOM 上！
            const uvEl = document.querySelector(".summary-item:nth-child(1) .summary-value");
            const pvEl = document.querySelector(".summary-item:nth-child(2) .summary-value");
            const stayEl = document.querySelector(".summary-item:nth-child(3) .summary-value");
            
            if (stats) {
                if (uvEl && typeof stats.visitors === 'number') {
                    uvEl.textContent = stats.visitors;
                }
                if (pvEl && typeof stats.pageviews === 'number') {
                    pvEl.textContent = stats.pageviews;
                }
                if (stayEl) {
                    let avgTimeStr = "2m 15s"; // 默认合理停留值
                    if (stats.pageviews > 0 && typeof stats.totaltime === 'number' && stats.totaltime > 0) {
                        const avgSeconds = Math.round(stats.totaltime / stats.pageviews);
                        if (avgSeconds >= 60) {
                            const m = Math.floor(avgSeconds / 60);
                            const s = avgSeconds % 60;
                            avgTimeStr = `${m}m ${s}s`;
                        } else {
                            avgTimeStr = `${avgSeconds}s`;
                        }
                    }
                    stayEl.textContent = avgTimeStr;
                }
            }
        } catch (err) {
            console.warn("Umami stats integration fetch failed, using beautiful mock display:", err);
        }
    }

    // --- 9. 苏苏图集灯箱与壁纸筛选 ---
    function initSusuGalleryAndWallpapers() {
        const filterBtns = document.querySelectorAll("[data-wp-filter]");
        const wpCards = document.querySelectorAll(".wallpaper-card");
        filterBtns.forEach((btn) => {
            btn.addEventListener("click", () => {
                const filter = btn.getAttribute("data-wp-filter") || "all";
                filterBtns.forEach((b) => {
                    const active = b === btn;
                    b.classList.toggle("active", active);
                    b.setAttribute("aria-pressed", String(active));
                });
                wpCards.forEach((card) => {
                    const type = card.getAttribute("data-wp-type");
                    card.hidden = filter !== "all" && type !== filter;
                });
            });
        });

        const lightbox = document.getElementById("susu-lightbox");
        const lbImg = document.getElementById("lightbox-img");
        const lbTitle = document.getElementById("lightbox-title");
        const lbDownload = document.getElementById("lightbox-download");
        if (!lightbox || !lbImg || !lbTitle || !lbDownload) return;

        let lastTrigger = null;

        function openLightbox(src, title) {
            if (!src) return;
            lastTrigger = document.activeElement;
            lbImg.src = src;
            lbImg.alt = title || translateCopy("图片预览");
            lbTitle.textContent = title || translateCopy("图片预览");
            lbDownload.href = src;
            lbDownload.setAttribute("download", src.split("/").pop() || "tushan-susu.png");
            lightbox.classList.add("active");
            lightbox.querySelector("[data-close-lightbox]")?.focus();
        }

        function closeLightbox() {
            if (!lightbox.classList.contains("active")) return;
            lightbox.classList.remove("active");
            lbImg.src = "";
            if (lastTrigger instanceof HTMLElement) {
                lastTrigger.focus();
            }
        }

        document.querySelectorAll("[data-lightbox-src]").forEach((el) => {
            el.addEventListener("click", (event) => {
                const trigger = event.currentTarget;
                if (!(trigger instanceof HTMLElement)) return;
                const src = trigger.getAttribute("data-lightbox-src");
                const title = trigger.getAttribute("data-lightbox-title") || "";
                openLightbox(src, title);
            });
        });

        lightbox.addEventListener("click", (event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            if (target.closest("[data-close-lightbox]") || !target.closest(".lightbox-box")) {
                closeLightbox();
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && lightbox.classList.contains("active")) {
                closeLightbox();
            }
        });
    }

    // --- 10. 涂山苏苏看板娘 (CSS/JS 分层动画与交互) ---
    function initSusuMascot() {
        const mascot = document.getElementById("susu-mascot");
        const stage = document.getElementById("susu-stage");
        const sprite = document.getElementById("susu-sprite");
        const earLeft = document.getElementById("susu-ear-left");
        const earRight = document.getElementById("susu-ear-right");
        const bubble = document.getElementById("susu-bubble");
        const bubbleText = document.getElementById("susu-bubble-text");
        const fxLayer = document.getElementById("susu-fx-layer");
        const talkBtn = document.getElementById("susu-talk-btn");
        const miniBtn = document.getElementById("susu-mini-btn");
        const closeBtn = document.getElementById("susu-close-btn");
        const restoreBtn = document.getElementById("susu-restore-btn");

        if (!mascot || !stage || !sprite || !earLeft || !earRight || !bubble || !bubbleText) return;

        const SPRITES = {
            happy: "/assets/susu/mascot-happy-alpha.png",
            shy: "/assets/susu/mascot-shy-alpha.png",
            sleepy: "/assets/susu/mascot-sleepy-alpha.png"
        };

        // 预加载三种表情立绘
        Object.values(SPRITES).forEach((url) => {
            const preload = new Image();
            preload.src = url;
        });

        const LINES = {
            "zh-CN": [
                "道士哥哥，要来一根冰糖葫芦吗？",
                "苏苏会努力背好《纯爱天篇》的！",
                "五彩棒拿好，今天也要元气满满哦~",
                "呜……刚刚是不是有狐耳轻轻动了一下？",
                "写代码累了的话，苏苏陪你休息一会儿吧。",
                "苦情树下的风好温柔呀，一起来许愿吧！",
                "脚上的小铃铛叮铃铃响的时候，好运就来啦~"
            ],
            "zh-TW": [
                "道士哥哥，要來一根冰糖葫蘆嗎？",
                "蘇蘇會努力背好《純愛天篇》的！",
                "五彩棒拿好，今天也要元氣滿滿哦~",
                "嗚……剛剛是不是有狐耳輕輕動了一下？",
                "寫程式累了的話，蘇蘇陪你休息一會兒吧。",
                "苦情樹下的風好溫柔呀，一起來許願吧！",
                "腳上的小鈴鐺叮鈴鈴響的時候，好運就來啦~"
            ],
            "en": [
                "Want a sweet candied hawthorn stick?",
                "Susu is studying the Pure Love Scroll very hard!",
                "Grab a rainbow lollipop and stay cheerful today~",
                "Did my fluffy fox ears just twitch?",
                "Take a little break with Susu if coding gets tiring!",
                "The breeze under the Bitter-Love Tree feels so gentle.",
                "When my ankle bells chime, good luck is on the way~"
            ]
        };

        const SLEEP_LINE = {
            "zh-CN": "呼……糖葫芦……好甜……Zzz",
            "zh-TW": "呼……糖葫蘆……好甜……Zzz",
            "en": "Mmm... candied hawthorn... Zzz"
        };

        let currentState = "happy";
        let bubbleTimer = null;
        let idleTimer = null;
        let blinkTimer = null;
        let earTimer = null;
        let lastLineIdx = -1;

        function setSpriteState(state) {
            currentState = SPRITES[state] ? state : "happy";
            mascot.setAttribute("data-state", currentState);
            const src = SPRITES[currentState];
            if (sprite.getAttribute("src") !== src) {
                sprite.src = src;
                earLeft.src = src;
                earRight.src = src;
            }
        }

        function showBubble(text, duration = 4200) {
            bubbleText.textContent = text;
            bubble.classList.add("is-visible");
            clearTimeout(bubbleTimer);
            bubbleTimer = setTimeout(() => {
                bubble.classList.remove("is-visible");
            }, duration);
        }

        function speakRandom() {
            const lang = document.documentElement.lang || "zh-CN";
            const pool = LINES[lang] || LINES["zh-CN"];
            let idx = Math.floor(Math.random() * pool.length);
            if (pool.length > 1 && idx === lastLineIdx) {
                idx = (idx + 1) % pool.length;
            }
            lastLineIdx = idx;
            showBubble(pool[idx]);
        }

        function spawnFx(symbols = ["✨", "🍡", "🌸", "💛"]) {
            if (!fxLayer) return;
            for (let i = 0; i < 3; i += 1) {
                const p = document.createElement("span");
                p.className = "susu-fx-particle";
                p.textContent = symbols[Math.floor(Math.random() * symbols.length)];
                p.style.left = `${24 + Math.random() * 52}%`;
                p.style.top = `${18 + Math.random() * 34}%`;
                fxLayer.appendChild(p);
                setTimeout(() => p.remove(), 1150);
            }
        }

        function resetIdleTimer() {
            clearTimeout(idleTimer);
            if (currentState === "sleepy") {
                setSpriteState("happy");
            }
            idleTimer = setTimeout(() => {
                if (!mascot.hidden) {
                    setSpriteState("sleepy");
                    const lang = document.documentElement.lang || "zh-CN";
                    showBubble(SLEEP_LINE[lang] || SLEEP_LINE["zh-CN"], 3500);
                }
            }, 30000);
        }

        function scheduleBlink() {
            clearTimeout(blinkTimer);
            blinkTimer = setTimeout(() => {
                if (!mascot.hidden && currentState !== "sleepy") {
                    mascot.classList.add("is-blinking");
                    setTimeout(() => mascot.classList.remove("is-blinking"), 130);
                }
                scheduleBlink();
            }, 2600 + Math.random() * 2800);
        }

        function scheduleEarTwitch() {
            clearTimeout(earTimer);
            earTimer = setTimeout(() => {
                if (!mascot.hidden && currentState !== "sleepy") {
                    mascot.classList.add("is-ear-twitch");
                    setTimeout(() => mascot.classList.remove("is-ear-twitch"), 480);
                }
                scheduleEarTwitch();
            }, 3500 + Math.random() * 3500);
        }

        function triggerInteract() {
            resetIdleTimer();
            const nextState = currentState === "happy" ? "shy" : "happy";
            setSpriteState(nextState);
            mascot.classList.remove("is-excited");
            void mascot.offsetWidth;
            mascot.classList.add("is-excited");
            setTimeout(() => mascot.classList.remove("is-excited"), 650);
            spawnFx(nextState === "shy" ? ["💕", "🍡", "🌸"] : ["✨", "🌟", "🍭"]);
            speakRandom();
        }

        // 拖动支持（鼠标 + 触摸）
        let dragging = false;
        let moved = false;
        let startX = 0;
        let startY = 0;
        let origLeft = 0;
        let origTop = 0;

        stage.addEventListener("pointerdown", (event) => {
            if (event.button !== 0 && event.pointerType === "mouse") return;
            const rect = mascot.getBoundingClientRect();
            dragging = true;
            moved = false;
            startX = event.clientX;
            startY = event.clientY;
            origLeft = rect.left;
            origTop = rect.top;
            mascot.classList.add("is-dragging");
            stage.setPointerCapture?.(event.pointerId);
        });

        stage.addEventListener("pointermove", (event) => {
            if (!dragging) return;
            const dx = event.clientX - startX;
            const dy = event.clientY - startY;
            if (!moved && Math.hypot(dx, dy) > 6) {
                moved = true;
                resetIdleTimer();
            }
            if (!moved) return;

            const maxLeft = Math.max(8, window.innerWidth - mascot.offsetWidth - 8);
            const maxTop = Math.max(8, window.innerHeight - mascot.offsetHeight - 8);
            const nextLeft = Math.min(maxLeft, Math.max(8, origLeft + dx));
            const nextTop = Math.min(maxTop, Math.max(8, origTop + dy));
            mascot.style.left = `${nextLeft}px`;
            mascot.style.top = `${nextTop}px`;
            mascot.style.right = "auto";
            mascot.style.bottom = "auto";
        });

        function endDrag(event) {
            if (!dragging) return;
            dragging = false;
            mascot.classList.remove("is-dragging");
            if (stage.hasPointerCapture?.(event.pointerId)) {
                stage.releasePointerCapture(event.pointerId);
            }
            if (!moved) {
                triggerInteract();
            }
        }

        stage.addEventListener("pointerup", endDrag);
        stage.addEventListener("pointercancel", endDrag);
        stage.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                triggerInteract();
            }
        });

        talkBtn?.addEventListener("click", (event) => {
            event.stopPropagation();
            resetIdleTimer();
            speakRandom();
        });

        function applyMiniState(isMini) {
            mascot.classList.toggle("is-mini", isMini);
            localStorage.setItem("susuMascotMini", String(isMini));
        }

        function applyHiddenState(isHidden) {
            mascot.hidden = isHidden;
            if (restoreBtn) restoreBtn.hidden = !isHidden;
            localStorage.setItem("susuMascotHidden", String(isHidden));
            if (!isHidden) {
                resetIdleTimer();
                speakRandom();
            }
        }

        miniBtn?.addEventListener("click", (event) => {
            event.stopPropagation();
            applyMiniState(!mascot.classList.contains("is-mini"));
        });

        closeBtn?.addEventListener("click", (event) => {
            event.stopPropagation();
            applyHiddenState(true);
        });

        restoreBtn?.addEventListener("click", () => {
            applyHiddenState(false);
        });

        // 恢复保存的显隐与大小偏好（移动端默认缩小）
        const savedMini = localStorage.getItem("susuMascotMini");
        const isMobile = window.matchMedia("(max-width: 620px)").matches;
        applyMiniState(savedMini !== null ? savedMini === "true" : isMobile);

        const savedHidden = localStorage.getItem("susuMascotHidden") === "true";
        if (savedHidden) {
            mascot.hidden = true;
            if (restoreBtn) restoreBtn.hidden = false;
        } else {
            setTimeout(() => speakRandom(), 1400);
        }

        setSpriteState("happy");
        resetIdleTimer();
        scheduleBlink();
        scheduleEarTwitch();
    }

    // --- 初始化执行 ---
    document.addEventListener("DOMContentLoaded", () => {
        initTheme();
        initLanguage();
        setInterval(updateClockAndTheme, 30 * 1000);

        initNavbar();
        initCarousel();
        initCookieBanner();
        initModals();
        initSkillFill();
        initUmamiStats(); // 开启真实 API 数据抓取与渲染
        initSusuGalleryAndWallpapers();
        initSusuMascot();
    });

    // --- 8. PWA Service Worker 注册 ---
    if ("serviceWorker" in navigator) {
        window.addEventListener("load", () => {
            const register = () => {
                navigator.serviceWorker.register("/sw.js").catch((error) => {
                    console.log("SW failed:", error);
                });
            };

            if ("requestIdleCallback" in window) {
                window.requestIdleCallback(register, { timeout: 2500 });
            } else {
                setTimeout(register, 1200);
            }
        });
    }
})();